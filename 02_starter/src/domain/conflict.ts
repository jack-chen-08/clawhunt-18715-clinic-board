//
// 18715 规则内核 · 排班冲突检测（R1 同医生同班 / 同诊室同段；R2 连续夜班）
//

import { ERROR_MESSAGE, RuleError, ShiftRecord } from "./types";

export interface ConflictInput {
  date: string;
  period: string;
  roomId: number;
  doctorId: number | null;
}

export interface ConflictOptions {
  /** 更新既有行时传入自身 id，避免与自己比较 */
  ignoreId?: number;
}

export interface ConflictHit {
  code: "DOCTOR_CONFLICT" | "ROOM_CONFLICT" | "CONSECUTIVE_NIGHT";
  message: string;
  entityId?: number;
}

function occupied(s: ShiftRecord): boolean {
  return s.status !== "VACANT" && s.doctorId !== null;
}

/** 同一医生同一时段重复排班 */
export function findDoctorConflict(
  candidate: ConflictInput,
  existing: ShiftRecord[],
  opts: ConflictOptions = {},
): ShiftRecord | undefined {
  if (candidate.doctorId === null) return undefined;
  return existing.find(
    (s) =>
      s.id !== opts.ignoreId &&
      occupied(s) &&
      s.date === candidate.date &&
      s.period === candidate.period &&
      s.doctorId === candidate.doctorId,
  );
}

/** 同一诊室同时段重复占用 */
export function findRoomConflict(
  candidate: ConflictInput,
  existing: ShiftRecord[],
  opts: ConflictOptions = {},
): ShiftRecord | undefined {
  return existing.find(
    (s) =>
      s.id !== opts.ignoreId &&
      occupied(s) &&
      s.date === candidate.date &&
      s.period === candidate.period &&
      s.roomId === candidate.roomId,
  );
}

// TODO(R2): 连续夜班限制（同一医生不得连续两个夜班）尚未实现，
// 需补 findConsecutiveNight() 并在 detectConflicts() 里作为第三类冲突命中。

/** 汇总一次排班请求命中的冲突（顺序：医生冲突 → 诊室冲突；R2 还需追加连续夜班） */
export function detectConflicts(
  candidate: ConflictInput,
  existing: ShiftRecord[],
  opts: ConflictOptions = {},
): ConflictHit[] {
  const hits: ConflictHit[] = [];
  const doctorHit = findDoctorConflict(candidate, existing, opts);
  if (doctorHit) hits.push({ code: "DOCTOR_CONFLICT", message: ERROR_MESSAGE.DOCTOR_CONFLICT, entityId: doctorHit.id });
  const roomHit = findRoomConflict(candidate, existing, opts);
  if (roomHit) hits.push({ code: "ROOM_CONFLICT", message: ERROR_MESSAGE.ROOM_CONFLICT, entityId: roomHit.id });
  return hits;
}

/** 拦截式校验：命中任一冲突即抛出 RuleError（HTTP 409） */
export function assertCanAssign(
  candidate: ConflictInput,
  existing: ShiftRecord[],
  opts: ConflictOptions = {},
): void {
  const hits = detectConflicts(candidate, existing, opts);
  if (hits.length > 0) {
    throw new RuleError(hits[0].code, hits[0].message, 409);
  }
}
