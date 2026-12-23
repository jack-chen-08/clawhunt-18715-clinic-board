//
// 18715 规则内核 · CSV 导出（含逗号、引号、换行转义）
//

import { DoctorRef, PERIOD_LABEL, Period, RoomRef, ShiftRecord, WEEKDAY_LABEL } from "./types";
import { weekdayIndex } from "./week";

export function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

export const SHIFT_CSV_HEADER = ["周次", "日期", "星期", "时段", "诊室", "医生", "职称", "状态", "版本"];

export function shiftsToCsv(
  weekStart: string,
  shifts: ShiftRecord[],
  doctors: DoctorRef[],
  rooms: RoomRef[],
): string {
  const docMap = new Map(doctors.map((d) => [d.id, d]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const lines = [SHIFT_CSV_HEADER.join(",")];
  const ordered = [...shifts].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.period !== b.period) return a.period < b.period ? -1 : 1;
    return a.roomId - b.roomId;
  });
  for (const s of ordered) {
    const doc = s.doctorId === null ? undefined : docMap.get(s.doctorId);
    const room = roomMap.get(s.roomId);
    lines.push(
      [
        weekStart,
        s.date,
        WEEKDAY_LABEL[weekdayIndex(s.date)],
        PERIOD_LABEL[s.period as Period] ?? s.period,
        room ? room.name : `#${s.roomId}`,
        doc ? doc.name : "",
        doc ? doc.title : "",
        s.status === "VACANT" ? "空缺" : s.status === "DRAFT" ? "草稿" : "已确认",
        s.version,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}
