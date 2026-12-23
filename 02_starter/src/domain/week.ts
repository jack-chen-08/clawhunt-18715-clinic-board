//
// 18715 规则内核 · 周历与日期工具（按自然日，统一以 YYYY-MM-DD 字符串运算，不依赖本机时区）
//

const DAY_MS = 24 * 60 * 60 * 1000;

export function toUtc(date: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) {
    throw new Error("日期格式应为 YYYY-MM-DD：" + date);
  }
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

export function isoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(date: string, n: number): string {
  return isoDate(new Date(toUtc(date).getTime() + n * DAY_MS));
}

/** 0=周一 … 6=周日 */
export function weekdayIndex(date: string): number {
  const w = toUtc(date).getUTCDay(); // 0=周日
  return (w + 6) % 7;
}

/** 取所在周的周一（周一 00:00 为一周起点；周日归入前一周） */
export function startOfWeek(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

/** 一周 7 天日期序列，周一在前 */
export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isValidDateString(date: string): boolean {
  try {
    toUtc(date);
    return true;
  } catch {
    return false;
  }
}
