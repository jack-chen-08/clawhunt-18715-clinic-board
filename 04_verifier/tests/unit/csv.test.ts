import { describe, expect, it } from "vitest";
import { csvCell, SHIFT_CSV_HEADER, shiftsToCsv } from "@app/domain/csv";
import type { DoctorRef, RoomRef, ShiftRecord } from "@app/domain/types";

const doctors: DoctorRef[] = [
  { id: 1, code: "D01", name: "张云帆", title: "主任医师", level: 3 },
  { id: 2, code: "D02", name: "李承泽", title: "主任医师", level: 3 },
];
const rooms: RoomRef[] = [
  { id: 1, code: "R1", name: "1号诊室" },
  { id: 3, code: "R3", name: "3号诊室" },
];
const shifts: ShiftRecord[] = [
  { id: 2, date: "2026-12-21", period: "AM", roomId: 3, doctorId: 2, status: "DRAFT", version: 2 },
  { id: 1, date: "2026-12-21", period: "AM", roomId: 1, doctorId: 1, status: "CONFIRMED", version: 1 },
  { id: 3, date: "2026-12-24", period: "PM", roomId: 3, doctorId: null, status: "VACANT", version: 2 },
];

describe("CSV 导出（R1 基线）", () => {
  it("表头 9 列", () => {
    expect(SHIFT_CSV_HEADER).toHaveLength(9);
    expect(SHIFT_CSV_HEADER[0]).toBe("周次");
  });

  it("行数 = 表头 1 行 + 班次条数", () => {
    const lines = shiftsToCsv("2026-12-21", shifts, doctors, rooms).trimEnd().split("\n");
    expect(lines).toHaveLength(4);
  });

  it("按时段 + 诊室排序", () => {
    const lines = shiftsToCsv("2026-12-21", shifts, doctors, rooms).trimEnd().split("\n");
    expect(lines[1]).toContain("1号诊室");
    expect(lines[2]).toContain("3号诊室");
    expect(lines[3]).toContain("2026-12-24");
  });

  it("空缺行状态记「空缺」且医生列为空", () => {
    const lines = shiftsToCsv("2026-12-21", shifts, doctors, rooms).trimEnd().split("\n");
    expect(lines[3]).toContain("空缺");
    expect(lines[3].split(",")[5]).toBe("");
  });

  it("逗号/引号/换行被转义", () => {
    expect(csvCell('甲,乙')).toBe('"甲,乙"');
    expect(csvCell('他说"好"')).toBe('"他说""好"""');
    expect(csvCell("甲\n乙")).toBe('"甲\n乙"');
  });

  it("输出以换行结束，星期列取中文", () => {
    const csv = shiftsToCsv("2026-12-21", shifts, doctors, rooms);
    expect(csv.endsWith("\n")).toBe(true);
    expect(csv.split("\n")[1].split(",")[2]).toBe("周一");
  });
});
