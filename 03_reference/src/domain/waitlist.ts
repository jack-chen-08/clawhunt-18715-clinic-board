//
// 18715 规则内核 · 候补队列排序与补位选人
// 规则：等级高者优先（level 降序），同级先到先得（createdAt 升序，再 id 升序）
//

import { ShiftRecord, WaitEntry } from "./types";

/**
 * 版本 A：先按先后时间排定，再做「按等级」稳定排序。
 * Array.prototype.sort 自 ES2019 起稳定，等价的等级项保持到达顺序。
 */
export function sortWaitlistStable(entries: WaitEntry[]): WaitEntry[] {
  const byArrival = [...entries].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id - b.id;
  });
  return byArrival.sort((a, b) => b.level - a.level);
}

/**
 * 版本 B：显式比较器一次排定（等级 → 到达时间 → id）。
 */
export function sortWaitlistComparator(entries: WaitEntry[]): WaitEntry[] {
  return [...entries].sort((a, b) => {
    if (b.level !== a.level) return b.level - a.level;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return a.id - b.id;
  });
}

/** 线上使用版本：显式比较器 */
export function sortWaitlist(entries: WaitEntry[]): WaitEntry[] {
  return sortWaitlistComparator(entries);
}

/** 候补队列中可补位的人选：状态 WAITING 且当前未被排在该班次 */
export function selectableEntries(
  entries: WaitEntry[],
  occupiedDoctorIds: number[],
): WaitEntry[] {
  const occupied = new Set(occupiedDoctorIds);
  return sortWaitlist(entries).filter((e) => e.status === "WAITING" && !occupied.has(e.doctorId));
}

/** 取队首可补位人选；无可用人选返回 null */
export function pickNextCandidate(
  entries: WaitEntry[],
  occupiedDoctorIds: number[],
): WaitEntry | null {
  const list = selectableEntries(entries, occupiedDoctorIds);
  return list.length > 0 ? list[0] : null;
}

/** 候补队列展示用：附带位次（1 起） */
export function withPositions(entries: WaitEntry[]): Array<WaitEntry & { position: number }> {
  return sortWaitlist(entries).map((e, i) => ({ ...e, position: i + 1 }));
}

/** 当前班次已被占用的医生集合 */
export function occupiedDoctorIds(shifts: ShiftRecord[], date: string, period: string): number[] {
  return shifts
    .filter((s) => s.date === date && s.period === period && s.status !== "VACANT" && s.doctorId !== null)
    .map((s) => s.doctorId as number);
}
