//
// 18715 数据访问层：把规则内核落到 Prisma + SQLite，并统一写审计日志
//

import { prisma } from "./prisma";
import { assertCanAssign } from "../domain/conflict";
import { shiftsToCsv } from "../domain/csv";
import {
  countShiftsPerDoctor,
  findConsecutiveNightDoctors,
  generateNextWeekDraft,
} from "../domain/rollover";
import { PERIOD_LABEL, Period, RuleError, ShiftRecord, isPeriod } from "../domain/types";
import { addDays, isValidDateString, isoDate, startOfWeek, todayIso, weekDates } from "../domain/week";
import { selectableEntries, sortWaitlist } from "../domain/waitlist";

interface ShiftRow {
  id: number;
  date: string;
  period: string;
  roomId: number;
  doctorId: number | null;
  status: string;
  version: number;
  source: string;
}

function toRecord(row: ShiftRow): ShiftRecord {
  return {
    id: row.id,
    date: row.date,
    period: row.period as Period,
    roomId: row.roomId,
    doctorId: row.doctorId,
    status: row.status,
    version: row.version,
    source: row.source,
  };
}

function isUniqueError(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

async function audit(entry: {
  actor?: string;
  action: string;
  entity: string;
  entityId: string | number;
  before?: unknown;
  after?: unknown;
}): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actor: entry.actor ?? "admin",
      action: entry.action,
      entity: entry.entity,
      entityId: String(entry.entityId),
      before: entry.before === undefined ? null : JSON.stringify(entry.before),
      after: entry.after === undefined ? null : JSON.stringify(entry.after),
    },
  });
}

export async function listDoctors() {
  return prisma.doctor.findMany({ orderBy: { id: "asc" } });
}

export async function listRooms() {
  return prisma.room.findMany({ orderBy: { id: "asc" } });
}

export async function getWeekView(weekParam?: string | null) {
  const baseDate = weekParam && isValidDateString(weekParam) ? weekParam : todayIso();
  const weekStart = startOfWeek(baseDate);
  const dates = weekDates(weekStart);
  const [doctors, rooms, shifts, waits, leaves] = await Promise.all([
    listDoctors(),
    listRooms(),
    prisma.shift.findMany({ where: { date: { in: dates } }, orderBy: [{ date: "asc" }, { period: "asc" }, { roomId: "asc" }] }),
    prisma.waitlistEntry.findMany({ where: { date: { in: dates } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.leave.findMany({ where: { date: { in: dates } }, orderBy: { id: "desc" } }),
  ]);
  return {
    weekStart,
    dates,
    doctors,
    rooms,
    shifts: shifts.map(toRecord),
    waits: waits.map((w) => ({
      id: w.id,
      date: w.date,
      period: w.period as Period,
      doctorId: w.doctorId,
      level: w.level,
      createdAt: w.createdAt.toISOString(),
      status: w.status,
    })),
    leaves: leaves.map((l) => ({ id: l.id, doctorId: l.doctorId, date: l.date, period: l.period, reason: l.reason })),
  };
}

export interface SaveShiftInput {
  date: string;
  period: string;
  roomId: number;
  doctorId: number | null;
  expectedVersion?: number;
  actor?: string;
}

export async function saveShift(input: SaveShiftInput) {
  const { date, period, roomId, doctorId } = input;
  if (!isValidDateString(date)) throw new RuleError("VALIDATION", "日期格式应为 YYYY-MM-DD", 400);
  if (!isPeriod(period)) throw new RuleError("VALIDATION", "时段只能是 AM/PM/NIGHT", 400);
  if (!Number.isInteger(roomId)) throw new RuleError("VALIDATION", "roomId 必须是整数", 400);
  if (doctorId !== null && !Number.isInteger(doctorId)) throw new RuleError("VALIDATION", "doctorId 必须是整数或 null", 400);

  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw new RuleError("VALIDATION", "诊室不存在", 400);
  if (doctorId !== null) {
    const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
    if (!doctor) throw new RuleError("VALIDATION", "医生不存在", 400);
  }

  const windowDates = [addDays(date, -1), date, addDays(date, 1)];
  const existing = await prisma.shift.findMany({ where: { date: { in: windowDates } } });
  const records = existing.map(toRecord);
  const slot = existing.find((s) => s.date === date && s.period === period && s.roomId === roomId);

  if (slot && slot.status !== "VACANT" && slot.doctorId !== null && slot.doctorId !== doctorId) {
    throw new RuleError("ROOM_CONFLICT", `诊室占用冲突：${room.name} 该时段已由他人占用`, 409);
  }
  if (slot && input.expectedVersion !== undefined && slot.version !== input.expectedVersion) {
    throw new RuleError(
      "VERSION_CONFLICT",
      `排班已被他人修改，请刷新后重试（当前版本 v${slot.version}，提交版本 v${input.expectedVersion}）`,
      409,
    );
  }

  const candidate: ShiftRecord = {
    date,
    period,
    roomId,
    doctorId,
    status: doctorId === null ? "VACANT" : "CONFIRMED",
    version: slot ? slot.version : 1,
  };
  assertCanAssign(candidate, records, { ignoreId: slot ? slot.id : undefined });

  const nextStatus = doctorId === null ? "VACANT" : "CONFIRMED";
  const saved = slot
    ? await prisma.shift.update({
        where: { id: slot.id },
        data: { doctorId, status: nextStatus, source: "MANUAL", version: { increment: 1 } },
      })
    : await prisma.shift.create({
        data: { date, period, roomId, doctorId, status: nextStatus, source: "MANUAL", version: 1 },
      });

  await audit({
    actor: input.actor,
    action: doctorId === null ? "SHIFT_VACATE" : "SHIFT_ASSIGN",
    entity: "Shift",
    entityId: saved.id,
    before: slot ? { doctorId: slot.doctorId, status: slot.status, version: slot.version } : null,
    after: { date, period, roomId, doctorId, status: saved.status, version: saved.version },
  });

  return toRecord(saved);
}

export async function confirmShift(id: number, actor?: string) {
  const shift = await prisma.shift.findUnique({ where: { id } });
  if (!shift) throw new RuleError("NOT_FOUND", "排班记录不存在", 404);
  if (shift.status !== "DRAFT") throw new RuleError("VALIDATION", "只有草稿状态的排班可以审核确认", 400);
  const updated = await prisma.shift.update({
    where: { id },
    data: { status: "CONFIRMED", version: { increment: 1 } },
  });
  await audit({
    actor,
    action: "SHIFT_CONFIRM",
    entity: "Shift",
    entityId: id,
    before: { status: shift.status, version: shift.version },
    after: { status: updated.status, version: updated.version },
  });
  return toRecord(updated);
}

export interface LeaveInput {
  doctorId: number;
  date: string;
  period: string;
  reason: string;
  actor?: string;
}

export async function recordLeave(input: LeaveInput) {
  const { doctorId, date, period, reason } = input;
  if (!isValidDateString(date)) throw new RuleError("VALIDATION", "日期格式应为 YYYY-MM-DD", 400);
  if (!isPeriod(period)) throw new RuleError("VALIDATION", "时段只能是 AM/PM/NIGHT", 400);
  if (!Number.isInteger(doctorId)) throw new RuleError("VALIDATION", "doctorId 必须是整数", 400);
  const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
  if (!doctor) throw new RuleError("VALIDATION", "医生不存在", 400);

  const dup = await prisma.leave.findFirst({ where: { doctorId, date, period } });
  if (dup) throw new RuleError("DUPLICATE_LEAVE", undefined, 409);

  let leave;
  try {
    leave = await prisma.leave.create({ data: { doctorId, date, period, reason: reason || "请假" } });
  } catch (e) {
    if (isUniqueError(e)) throw new RuleError("DUPLICATE_LEAVE", undefined, 409);
    throw e;
  }
  await audit({
    actor: input.actor,
    action: "LEAVE_CREATE",
    entity: "Leave",
    entityId: leave.id,
    before: null,
    after: { doctorId, date, period, reason: leave.reason },
  });

  let vacated: ShiftRecord | null = null;
  let filled: ShiftRecord | null = null;
  let notification: { kind: string; message: string; doctorId: number | null } | null = null;

  const slot = await prisma.shift.findFirst({ where: { date, period, doctorId, status: { not: "VACANT" } } });
  if (!slot) {
    return { leave, vacated, filled, notification };
  }

  const vacatedRow = await prisma.shift.update({
    where: { id: slot.id },
    data: { doctorId: null, status: "VACANT", version: { increment: 1 } },
  });
  vacated = toRecord(vacatedRow);
  await audit({
    actor: input.actor,
    action: "SHIFT_VACATE",
    entity: "Shift",
    entityId: slot.id,
    before: { doctorId: slot.doctorId, status: slot.status, version: slot.version },
    after: { doctorId: null, status: "VACANT", version: vacatedRow.version, reason: "请假" },
  });

  const room = await prisma.room.findUnique({ where: { id: slot.roomId } });
  const roomName = room ? room.name : `#${slot.roomId}`;
  const entries = await prisma.waitlistEntry.findMany({
    where: { date, period, status: "WAITING" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const mappedEntries = entries.map((w) => ({
    id: w.id,
    date: w.date,
    period: w.period as Period,
    doctorId: w.doctorId,
    level: w.level,
    createdAt: w.createdAt.toISOString(),
    status: w.status,
  }));
  const windowShifts = (
    await prisma.shift.findMany({ where: { date: { in: [addDays(date, -1), date, addDays(date, 1)] } } })
  ).map(toRecord);

  const candidates = selectableEntries(mappedEntries, []);
  let chosen = null as null | (typeof candidates)[number];
  for (const cand of candidates) {
    try {
      assertCanAssign(
        { date, period, roomId: slot.roomId, doctorId: cand.doctorId },
        windowShifts,
        { ignoreId: slot.id },
      );
      chosen = cand;
      break;
    } catch {
      /* 该候选与既有排班冲突，顺延下一位 */
    }
  }

  if (chosen) {
    const candDoc = await prisma.doctor.findUnique({ where: { id: chosen.doctorId } });
    const filledRow = await prisma.shift.update({
      where: { id: slot.id },
      data: { doctorId: chosen.doctorId, status: "CONFIRMED", version: { increment: 1 } },
    });
    filled = toRecord(filledRow);
    await prisma.waitlistEntry.update({ where: { id: chosen.id }, data: { status: "FILLED" } });
    const message = `${candDoc ? candDoc.name : "候补医生"} 自动补位 ${date} ${PERIOD_LABEL[period as Period]} ${roomName}`;
    await prisma.notification.create({
      data: { date, period, shiftId: slot.id, doctorId: chosen.doctorId, kind: "AUTO_FILL", message },
    });
    notification = { kind: "AUTO_FILL", message, doctorId: chosen.doctorId };
    await audit({
      actor: input.actor,
      action: "WAIT_FILL",
      entity: "Shift",
      entityId: slot.id,
      before: { doctorId: null, status: "VACANT", version: vacatedRow.version },
      after: { doctorId: chosen.doctorId, status: "CONFIRMED", version: filledRow.version, waitlistId: chosen.id },
    });
  } else {
    const message = `${date} ${PERIOD_LABEL[period as Period]} ${roomName} 出现空缺，候补队列暂无可补人选`;
    await prisma.notification.create({
      data: { date, period, shiftId: slot.id, doctorId: null, kind: "VACANT_NOTICE", message },
    });
    notification = { kind: "VACANT_NOTICE", message, doctorId: null };
  }

  return { leave, vacated, filled, notification };
}

export async function addWaitlist(input: { doctorId: number; date: string; period: string; actor?: string }) {
  const { doctorId, date, period } = input;
  if (!isValidDateString(date)) throw new RuleError("VALIDATION", "日期格式应为 YYYY-MM-DD", 400);
  if (!isPeriod(period)) throw new RuleError("VALIDATION", "时段只能是 AM/PM/NIGHT", 400);
  const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
  if (!doctor) throw new RuleError("VALIDATION", "医生不存在", 400);

  const dup = await prisma.waitlistEntry.findFirst({ where: { doctorId, date, period } });
  if (dup) throw new RuleError("DUPLICATE_WAITLIST", undefined, 409);

  let entry;
  try {
    entry = await prisma.waitlistEntry.create({
      data: { doctorId, date, period, level: doctor.level, status: "WAITING" },
    });
  } catch (e) {
    if (isUniqueError(e)) throw new RuleError("DUPLICATE_WAITLIST", undefined, 409);
    throw e;
  }
  await audit({
    actor: input.actor,
    action: "WAITLIST_ADD",
    entity: "WaitlistEntry",
    entityId: entry.id,
    before: null,
    after: { doctorId, date, period, level: doctor.level },
  });
  return entry;
}

export async function listWaitlist(date?: string | null, period?: string | null) {
  const where: Record<string, unknown> = {};
  if (date) where.date = date;
  if (period && isPeriod(period)) where.period = period;
  const rows = await prisma.waitlistEntry.findMany({
    where,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  // 对外顺序即候补队列规则顺序：等级高优先，同级先到先得（先到时间再 id）
  return sortWaitlist(
    rows.map((w) => ({
      id: w.id,
      date: w.date,
      period: w.period as Period,
      doctorId: w.doctorId,
      level: w.level,
      createdAt: w.createdAt.toISOString(),
      status: w.status,
    })),
  );
}

export async function listNotifications(limit = 50) {
  return prisma.notification.findMany({ orderBy: { id: "desc" }, take: limit });
}

export async function listLeaves(limit = 50) {
  return prisma.leave.findMany({ orderBy: { id: "desc" }, take: limit });
}

export async function rollover(input: { fromWeekStart?: string | null; seed?: number; actor?: string } = {}) {
  const anchor = input.fromWeekStart && isValidDateString(input.fromWeekStart) ? input.fromWeekStart : todayIso();
  const target = addDays(startOfWeek(anchor), 7);
  const [doctors, rooms, previous] = await Promise.all([
    listDoctors(),
    listRooms(),
    prisma.shift.findMany({ where: { date: addDays(target, -1) } }),
  ]);
  const plan = generateNextWeekDraft({
    weekStart: target,
    doctors,
    rooms,
    seed: input.seed ?? 20261222,
    previous: previous.map(toRecord),
  });

  let created = 0;
  let skipped = 0;
  for (const s of plan.shifts) {
    const slot = await prisma.shift.findFirst({ where: { date: s.date, period: s.period, roomId: s.roomId } });
    if (slot && slot.status !== "VACANT" && slot.doctorId !== null) {
      skipped += 1;
      continue;
    }
    if (slot) {
      await prisma.shift.update({
        where: { id: slot.id },
        data: { doctorId: s.doctorId, status: "DRAFT", source: "ROLLOVER", version: { increment: 1 } },
      });
    } else {
      await prisma.shift.create({
        data: {
          date: s.date,
          period: s.period,
          roomId: s.roomId,
          doctorId: s.doctorId,
          status: "DRAFT",
          source: "ROLLOVER",
          version: 1,
        },
      });
    }
    created += 1;
  }

  await audit({
    actor: input.actor,
    action: "ROLLOVER",
    entity: "Week",
    entityId: target,
    before: null,
    after: { weekStart: target, created, skipped, seed: input.seed ?? 20261222 },
  });

  return { weekStart: target, dates: plan.dates, created, skipped };
}

export async function getStats(weekParam?: string | null) {
  const baseDate = weekParam && isValidDateString(weekParam) ? weekParam : todayIso();
  const weekStart = startOfWeek(baseDate);
  const dates = weekDates(weekStart);
  const [doctors, shifts] = await Promise.all([
    listDoctors(),
    prisma.shift.findMany({ where: { date: { in: dates } } }),
  ]);
  const records = shifts.map(toRecord);
  const counts = countShiftsPerDoctor(records, dates);
  const nights: Record<number, number> = {};
  for (const s of records) {
    if (s.period === "NIGHT" && s.status !== "VACANT" && s.doctorId !== null) {
      nights[s.doctorId] = (nights[s.doctorId] ?? 0) + 1;
    }
  }
  return {
    weekStart,
    dates,
    rows: doctors.map((d) => ({
      doctorId: d.id,
      code: d.code,
      name: d.name,
      title: d.title,
      level: d.level,
      shifts: counts[d.id] ?? 0,
      nights: nights[d.id] ?? 0,
    })),
    consecutiveNightDoctors: findConsecutiveNightDoctors(records),
    totalShifts: records.filter((s) => s.status !== "VACANT").length,
    vacantShifts: records.filter((s) => s.status === "VACANT").length,
  };
}

export async function exportCsv(weekParam?: string | null) {
  const view = await getWeekView(weekParam);
  return shiftsToCsv(view.weekStart, view.shifts, view.doctors, view.rooms);
}

export async function listAudit(limit = 100) {
  return prisma.auditLog.findMany({ orderBy: { id: "desc" }, take: limit });
}

export function currentWeekParam(): string {
  return startOfWeek(isoDate(new Date()));
}
