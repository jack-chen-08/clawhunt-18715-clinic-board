import { describe, expect, it } from "vitest";
import { addDays, isValidDateString, startOfWeek, weekdayIndex, weekDates } from "@app/domain/week";

describe("周历工具（R1 基线）", () => {
  it("周三落在周一开头的那一周", () => {
    expect(startOfWeek("2026-12-23")).toBe("2026-12-21");
  });

  it("周日本身归入前一周", () => {
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21");
  });

  it("周一取自身", () => {
    expect(startOfWeek("2026-12-21")).toBe("2026-12-21");
  });

  it("一周 7 天，周日收尾", () => {
    const d = weekDates("2026-12-21");
    expect(d).toHaveLength(7);
    expect(d[0]).toBe("2026-12-21");
    expect(d[6]).toBe("2026-12-27");
  });

  it("跨月跨年加法正确", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2026-12-28", 6)).toBe("2027-01-03");
  });

  it("星期序号 0=周一 6=周日", () => {
    expect(weekdayIndex("2026-12-21")).toBe(0);
    expect(weekdayIndex("2026-12-27")).toBe(6);
  });

  it("非法日期串被拒", () => {
    expect(isValidDateString("2026-12-21")).toBe(true);
    expect(isValidDateString("2026/12/21")).toBe(false);
    expect(isValidDateString("2026-12-1")).toBe(false);
  });
});
