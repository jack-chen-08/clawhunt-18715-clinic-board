import { describe, expect, it } from "vitest";
import { detectConflicts, findDoctorConflict, findRoomConflict } from "../src/domain/conflict";
import { csvCell, shiftsToCsv } from "../src/domain/csv";
import { ShiftRecord } from "../src/domain/types";
import { addDays, startOfWeek, weekDates, weekdayIndex } from "../src/domain/week";

const base: ShiftRecord[] = [
  { id: 1, date: "2026-12-21", period: "AM", roomId: 1, doctorId: 1, status: "CONFIRMED", version: 1 },
  { id: 2, date: "2026-12-21", period: "AM", roomId: 2, doctorId: 3, status: "CONFIRMED", version: 1 },
  { id: 3, date: "2026-12-21", period: "NIGHT", roomId: 1, doctorId: 1, status: "CONFIRMED", version: 1 },
];

describe("R1 既有功能回归（周历 / 冲突 / CSV）", () => {
  it("周一起点：周日归入前一周，一周 7 天", () => {
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21");
    expect(weekDates("2026-12-21")).toHaveLength(7);
    expect(weekdayIndex("2026-12-21")).toBe(0);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("同医生同时段重复排班判为医生冲突", () => {
    const hit = findDoctorConflict({ date: "2026-12-21", period: "AM", roomId: 3, doctorId: 1 }, base);
    expect(hit?.id).toBe(1);
  });

  it("同诊室同时段被他人占用判为诊室冲突", () => {
    const hit = findRoomConflict({ date: "2026-12-21", period: "AM", roomId: 2, doctorId: 5 }, base);
    expect(hit?.id).toBe(2);
  });

  it("更新自身时忽略自己（不误报冲突）", () => {
    const hits = detectConflicts({ date: "2026-12-21", period: "AM", roomId: 1, doctorId: 1 }, base, {
      ignoreId: 1,
    });
    expect(hits.some((h) => h.code === "DOCTOR_CONFLICT")).toBe(false);
  });

  it("不冲突的新排班放行，且空缺行不占位", () => {
    const vacant: ShiftRecord[] = [
      { id: 9, date: "2026-12-24", period: "PM", roomId: 3, doctorId: null, status: "VACANT", version: 1 },
    ];
    expect(detectConflicts({ date: "2026-12-24", period: "PM", roomId: 3, doctorId: 2 }, vacant)).toHaveLength(0);
    expect(detectConflicts({ date: "2026-12-22", period: "PM", roomId: 4, doctorId: 2 }, base)).toHaveLength(0);
  });

  it("CSV 导出：含表头、逗号转义与空医生单元格", () => {
    expect(csvCell('a,b"c')).toBe('"a,b""c"');
    const csv = shiftsToCsv(
      "2026-12-21",
      [
        { date: "2026-12-21", period: "AM", roomId: 1, doctorId: 1, status: "CONFIRMED", version: 1 },
        { date: "2026-12-21", period: "PM", roomId: 2, doctorId: null, status: "VACANT", version: 1 },
      ],
      [{ id: 1, code: "D01", name: "张云帆", title: "主任医师", level: 3 }],
      [
        { id: 1, code: "R1", name: "1号诊室" },
        { id: 2, code: "R2", name: "2号诊室" },
      ],
    );
    const lines = csv.trim().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("周次,日期,星期,时段");
    expect(lines[1]).toContain("张云帆");
    expect(lines[2]).toContain("空缺");
  });
});
