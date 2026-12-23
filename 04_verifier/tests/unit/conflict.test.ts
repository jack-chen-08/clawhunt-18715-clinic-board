import { describe, expect, it } from "vitest";
import { assertCanAssign, detectConflicts, findDoctorConflict, findRoomConflict } from "@app/domain/conflict";
import type { ShiftRecord } from "@app/domain/types";

const base: ShiftRecord[] = [
  { id: 1, date: "2026-12-21", period: "AM", roomId: 1, doctorId: 1, status: "CONFIRMED", version: 1 },
  { id: 2, date: "2026-12-21", period: "AM", roomId: 2, doctorId: 3, status: "CONFIRMED", version: 1 },
  { id: 3, date: "2026-12-21", period: "NIGHT", roomId: 1, doctorId: 2, status: "CONFIRMED", version: 1 },
  { id: 4, date: "2026-12-24", period: "PM", roomId: 3, doctorId: null, status: "VACANT", version: 2 },
];

describe("排班冲突检测（R1 基线）", () => {
  it("同医生同时段命中医生冲突", () => {
    const hit = findDoctorConflict({ date: "2026-12-21", period: "AM", roomId: 4, doctorId: 1 }, base);
    expect(hit?.id).toBe(1);
  });

  it("同诊室同时段命中诊室冲突", () => {
    const hit = findRoomConflict({ date: "2026-12-21", period: "AM", roomId: 2, doctorId: 6 }, base);
    expect(hit?.id).toBe(2);
  });

  it("空缺行不占位，既不挡医生也不挡诊室", () => {
    const cand = { date: "2026-12-24", period: "PM", roomId: 3, doctorId: 5 };
    expect(findRoomConflict(cand, base)).toBeUndefined();
    expect(findDoctorConflict(cand, base)).toBeUndefined();
  });

  it("医生置空不会命中医生冲突", () => {
    expect(findDoctorConflict({ date: "2026-12-21", period: "AM", roomId: 4, doctorId: null }, base)).toBeUndefined();
  });

  it("更新自身时用 ignoreId 排除自己", () => {
    const cand = { date: "2026-12-21", period: "AM", roomId: 1, doctorId: 1 };
    expect(findDoctorConflict(cand, base, { ignoreId: 1 })).toBeUndefined();
    expect(findRoomConflict(cand, base, { ignoreId: 1 })).toBeUndefined();
  });

  it("换诊室给同一医生仍然冲突（跨诊室抓医生冲突）", () => {
    const hits = detectConflicts({ date: "2026-12-21", period: "AM", roomId: 4, doctorId: 3 }, base);
    expect(hits.map((h) => h.code)).toContain("DOCTOR_CONFLICT");
  });

  it("未占用组合不报冲突", () => {
    const hits = detectConflicts({ date: "2026-12-22", period: "AM", roomId: 3, doctorId: 6 }, base);
    expect(hits).toHaveLength(0);
  });

  it("assertCanAssign 命中即抛 409", () => {
    expect(() => assertCanAssign({ date: "2026-12-21", period: "AM", roomId: 4, doctorId: 1 }, base)).toThrow(/医生时段冲突/);
  });
});
