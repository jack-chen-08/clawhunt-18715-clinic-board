//
// 18715 规则内核 · 跨周排班草稿生成（每周一 00:00 以固定种子生成下一周草稿，跨月周照常）
//

import { DoctorRef, RoomRef, ShiftRecord } from "./types";
import { addDays, weekDates } from "./week";

/** FNV-1a 32 位哈希，把「种子 + 周次」折成 PRNG 初值 */
export function hashSeed(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32：确定性伪随机数发生器（0 ≤ x < 1） */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface RolloverInput {
  weekStart: string;
  doctors: DoctorRef[];
  rooms: RoomRef[];
  /** 固定种子，默认 20261222 */
  seed?: number | string;
  /** 该周之前已存在的排班（用于前一日夜班判断） */
  previous?: ShiftRecord[];
}

export interface RolloverPlan {
  weekStart: string;
  dates: string[];
  shifts: ShiftRecord[];
}

const DAY_PERIODS: Array<"AM" | "PM" | "NIGHT"> = ["AM", "PM", "NIGHT"];

/**
 * 生成下一周草稿：每班次按 3/4/2 间诊室排班（上午 4、下午 4、夜班 2），
 * 同一医生同一时段不重复，夜班不与前一自然日夜班撞人（不连续两个夜班）。
 */
export function generateNextWeekDraft(input: RolloverInput): RolloverPlan {
  const seedValue = input.seed ?? 20261222;
  const rng = mulberry32(hashSeed(`${seedValue}|${input.weekStart}`));
  const dates = weekDates(input.weekStart);
  const doctors = [...input.doctors].sort((a, b) => a.id - b.id);
  const rooms = [...input.rooms].sort((a, b) => a.id - b.id);
  if (doctors.length === 0 || rooms.length === 0) {
    return { weekStart: input.weekStart, dates, shifts: [] };
  }

  const nightBefore = new Map<string, Set<number>>();
  for (const s of input.previous ?? []) {
    if (s.period === "NIGHT" && s.status !== "VACANT" && s.doctorId !== null) {
      const set = nightBefore.get(s.date) ?? new Set<number>();
      set.add(s.doctorId);
      nightBefore.set(s.date, set);
    }
  }

  const load = new Map<number, number>(doctors.map((d) => [d.id, 0]));
  const shifts: ShiftRecord[] = [];
  for (const date of dates) {
    const prevNight = nightBefore.get(addDays(date, -1)) ?? new Set<number>();
    for (const period of DAY_PERIODS) {
      const roomCount = period === "NIGHT" ? Math.min(2, rooms.length) : Math.min(4, rooms.length);
      // 每班次先按种子洗牌得到并列次序，再按「本周班次少者优先」稳定排序，
      // 使每人每周班次数相对均衡（极差不超过 1~2），且固定种子可复现。
      const order = [...doctors];
      for (let i = order.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      order.sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0));
      const chosen: DoctorRef[] = [];
      for (let k = 0; k < order.length && chosen.length < roomCount; k += 1) {
        const doc = order[k];
        if (period === "NIGHT" && prevNight.has(doc.id)) continue;
        chosen.push(doc);
      }
      for (const doc of chosen) load.set(doc.id, (load.get(doc.id) ?? 0) + 1);
      for (let i = 0; i < chosen.length; i += 1) {
        shifts.push({
          date,
          period,
          roomId: rooms[i].id,
          doctorId: chosen[i].id,
          status: "DRAFT",
          version: 1,
          source: "ROLLOVER",
        });
      }
      if (period === "NIGHT") {
        const set = nightBefore.get(date) ?? new Set<number>();
        for (const d of chosen) set.add(d.id);
        nightBefore.set(date, set);
      }
    }
  }
  return { weekStart: input.weekStart, dates, shifts };
}

/** 每人每周班次数（不含空缺行） */
export function countShiftsPerDoctor(
  shifts: ShiftRecord[],
  dates: string[],
): Record<number, number> {
  const inWeek = new Set(dates);
  const counts: Record<number, number> = {};
  for (const s of shifts) {
    if (!inWeek.has(s.date)) continue;
    if (s.status === "VACANT" || s.doctorId === null) continue;
    counts[s.doctorId] = (counts[s.doctorId] ?? 0) + 1;
  }
  return counts;
}

/** 找出连续两个夜班的医生（相邻自然日夜班同人） */
export function findConsecutiveNightDoctors(shifts: ShiftRecord[]): number[] {
  const byDate = new Map<string, Set<number>>();
  for (const s of shifts) {
    if (s.period !== "NIGHT" || s.status === "VACANT" || s.doctorId === null) continue;
    const set = byDate.get(s.date) ?? new Set<number>();
    set.add(s.doctorId);
    byDate.set(s.date, set);
  }
  const bad = new Set<number>();
  for (const [date, set] of byDate) {
    const next = byDate.get(addDays(date, 1));
    if (!next) continue;
    for (const id of set) if (next.has(id)) bad.add(id);
  }
  return [...bad].sort((a, b) => a - b);
}
