import { describe, expect, it } from "vitest";
import {
  countShiftsPerDoctor,
  findConsecutiveNightDoctors,
  generateNextWeekDraft,
  hashSeed,
  mulberry32,
} from "@app/domain/rollover";

const doctors = [
  { id: 1, code: "D01", name: "张云帆", title: "主任医师", level: 3 },
  { id: 2, code: "D02", name: "李承泽", title: "主任医师", level: 3 },
  { id: 3, code: "D03", name: "王砚秋", title: "主治医师", level: 2 },
  { id: 4, code: "D04", name: "赵承安", title: "主治医师", level: 2 },
  { id: 5, code: "D05", name: "孙予宁", title: "住院医师", level: 1 },
  { id: 6, code: "D06", name: "周知行", title: "住院医师", level: 1 },
];
const rooms = [
  { id: 1, code: "R1", name: "1 号诊室" },
  { id: 2, code: "R2", name: "2 号诊室" },
  { id: 3, code: "R3", name: "3 号诊室" },
  { id: 4, code: "R4", name: "4 号诊室" },
];

function plan(weekStart: string, seed = 20261222) {
  return generateNextWeekDraft({ weekStart, doctors, rooms, seed });
}

describe("跨周草稿生成", () => {
  it("每班次按上午 4、下午 4、夜班 2 排满，共 70 条", () => {
    const p = plan("2026-12-28");
    expect(p.dates).toHaveLength(7);
    expect(p.shifts).toHaveLength(70);
    expect(p.shifts.filter((s) => s.period === "NIGHT")).toHaveLength(14);
  });
  it("生成结果全部是 DRAFT 且来源为 ROLLOVER", () => {
    const p = plan("2026-12-28");
    expect(p.shifts.every((s) => s.status === "DRAFT")).toBe(true);
    expect(p.shifts.every((s) => s.source === "ROLLOVER")).toBe(true);
  });
  it("同一医生同一时段不重复出现", () => {
    const p = plan("2026-12-28");
    const keys = p.shifts.map((s) => `${s.date}|${s.period}|${s.doctorId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("同一诊室同一时段不重复占用", () => {
    const p = plan("2026-12-28");
    const keys = p.shifts.map((s) => `${s.date}|${s.period}|${s.roomId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("固定种子可复现：两次生成逐条一致", () => {
    expect(plan("2026-12-28").shifts).toEqual(plan("2026-12-28").shifts);
  });
  it("换种子结果变化（种子确实参与随机）", () => {
    const a = plan("2026-12-28", 20261222).shifts.map((s) => s.doctorId).join(",");
    const b = plan("2026-12-28", 20261223).shifts.map((s) => s.doctorId).join(",");
    expect(a).not.toBe(b);
  });
  it("不出现同一医生连续两个自然日夜班", () => {
    const p = plan("2026-12-28");
    expect(findConsecutiveNightDoctors(p.shifts)).toEqual([]);
  });
  it("前一自然日已有夜班时，新一周首日夜班避开该医生", () => {
    const prev = [
      { date: "2026-12-27", period: "NIGHT" as const, roomId: 1, doctorId: 1, status: "CONFIRMED", version: 1 },
      { date: "2026-12-27", period: "NIGHT" as const, roomId: 2, doctorId: 2, status: "CONFIRMED", version: 1 },
    ];
    const p = generateNextWeekDraft({ weekStart: "2026-12-28", doctors, rooms, seed: 20261222, previous: prev });
    const firstNight = p.shifts.filter((s) => s.date === "2026-12-28" && s.period === "NIGHT");
    expect(firstNight.map((s) => s.doctorId)).not.toContain(1);
    expect(firstNight.map((s) => s.doctorId)).not.toContain(2);
  });
  it("跨月周照常生成 7 天（含 2027-01-01）", () => {
    const p = plan("2026-12-28");
    expect(p.dates[0]).toBe("2026-12-28");
    expect(p.dates).toContain("2027-01-01");
    expect(p.dates[6]).toBe("2027-01-03");
  });
  it("跨年周起点 2026-12-28 的下一周是 2027-01-04", () => {
    expect(plan("2027-01-04").dates[0]).toBe("2027-01-04");
  });
  it("每人每周班次数合计等于班次总数", () => {
    const p = plan("2026-12-28");
    const counts = countShiftsPerDoctor(p.shifts, p.dates);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(70);
  });
  it("每人每周班次数相对均衡（差不超过 2）", () => {
    const p = plan("2026-12-28");
    const counts = Object.values(countShiftsPerDoctor(p.shifts, p.dates));
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(2);
  });
  it("哈希与 PRNG 确定：同输入同输出", () => {
    expect(hashSeed("20261222|2026-12-28")).toBe(hashSeed("20261222|2026-12-28"));
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it("医生或诊室为空时不生成任何草稿", () => {
    expect(generateNextWeekDraft({ weekStart: "2026-12-28", doctors: [], rooms, seed: 1 }).shifts).toEqual([]);
  });
});
