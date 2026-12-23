//
// 18715 数据访问层（R1 基线）
// TODO(R2): 请假后的候补自动补位与通知、候补队列读写、跨周草稿生成、每人每周统计
// TODO(R3): 审计日志写入、CSV 导出、乐观锁版本号校验
//

import { prisma } from "./prisma";
import { findDoctorConflict, findRoomConflict } from "../domain/conflict";
import { Period, RuleError, ShiftRecord, isPeriod } from "../domain/types";
import { addDays, isValidDateString, startOfWeek, todayIso, weekDates } from "../domain/week";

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
  actor?: string;
}

/** 保存一条排班：仅拦「同医生同班」「同诊室同段」两类冲突 */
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
  const rows = await prisma.shift.findMany({ where: { date: { in: windowDates } } });
  const records = rows.map(toRecord);
  const slot = rows.find((s) => s.date === date && s.period === period && s.roomId === roomId);

  if (slot && slot.status !== "VACANT" && slot.doctorId !== null && slot.doctorId !== doctorId) {
    throw new RuleError("ROOM_CONFLICT", `诊室占用冲突：${room.name} 该时段已由他人占用`, 409);
  }

  const candidate: ShiftRecord = {
    date,
    period,
    roomId,
    doctorId,
    status: doctorId === null ? "VACANT" : "CONFIRMED",
    version: slot ? slot.version : 1,
  };
  const ignoreId = slot ? slot.id : undefined;
  const doctorHit = findDoctorConflict(candidate, records, { ignoreId });
  if (doctorHit) throw new RuleError("DOCTOR_CONFLICT", undefined, 409);
  const roomHit = findRoomConflict(candidate, records, { ignoreId });
  if (roomHit) throw new RuleError("ROOM_CONFLICT", `诊室占用冲突：${room.name} 该时段已由他人占用`, 409);

  const nextStatus = doctorId === null ? "VACANT" : "CONFIRMED";
  // TODO(R3): 落库前比对 expectedVersion，不一致回 409 VERSION_CONFLICT（乐观锁）
  const saved = slot
    ? await prisma.shift.update({
        where: { id: slot.id },
        data: { doctorId, status: nextStatus, source: "MANUAL", version: { increment: 1 } },
      })
    : await prisma.shift.create({
        data: { date, period, roomId, doctorId, status: nextStatus, source: "MANUAL", version: 1 },
      });
  // TODO(R3): 每次写操作落一条 AuditLog（操作人/时间/对象/前后值）
  return toRecord(saved);
}

export interface LeaveInput {
  doctorId: number;
  date: string;
  period: string;
  reason: string;
  actor?: string;
}

/** 请假登记：落 Leave 表并把该医生当班的那一条排班置为 VACANT */
export async function recordLeave(input: LeaveInput) {
  const { doctorId, date, period, reason } = input;
  if (!isValidDateString(date)) throw new RuleError("VALIDATION", "日期格式应为 YYYY-MM-DD", 400);
  if (!isPeriod(period)) throw new RuleError("VALIDATION", "时段只能是 AM/PM/NIGHT", 400);
  if (!Number.isInteger(doctorId)) throw new RuleError("VALIDATION", "doctorId 必须是整数", 400);
  const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
  if (!doctor) throw new RuleError("VALIDATION", "医生不存在", 400);

  const dup = await prisma.leave.findFirst({ where: { doctorId, date, period } });
  if (dup) throw new RuleError("DUPLICATE_LEAVE", undefined, 409);

  const leave = await prisma.leave.create({ data: { doctorId, date, period, reason: reason || "请假" } });

  const slot = await prisma.shift.findFirst({ where: { date, period, doctorId, status: { not: "VACANT" } } });
  let vacated = null;
  if (slot) {
    const row = await prisma.shift.update({
      where: { id: slot.id },
      data: { doctorId: null, status: "VACANT", version: { increment: 1 } },
    });
    vacated = toRecord(row);
  }
  // TODO(R2): 空缺出现后从候补队列按「等级高优先、同级先到先得」自动补位，并写一条 Notification 记录
  return { leave, vacated, filled: null, notification: null };
}

export async function listLeaves() {
  return prisma.leave.findMany({ orderBy: { id: "desc" }, take: 50 });
}
