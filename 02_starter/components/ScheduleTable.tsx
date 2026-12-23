// 只读排班表（R1 基线）：展示一周 7 天 × 3 时段 × 4 诊室
import { PERIODS, PERIOD_LABEL, WEEKDAY_LABEL } from "../src/domain/types";
import { weekdayIndex } from "../src/domain/week";

export interface Props {
  view: {
    weekStart: string;
    dates: string[];
    doctors: Array<{ id: number; code: string; name: string; title: string }>;
    rooms: Array<{ id: number; code: string; name: string }>;
    shifts: Array<{ date: string; period: string; roomId: number; doctorId: number | null; status: string; version: number }>;
  };
}

const STATUS_LABEL: Record<string, string> = { CONFIRMED: "已确认", DRAFT: "草稿", VACANT: "空缺" };

export default function ScheduleTable({ view }: Props) {
  const docMap = new Map(view.doctors.map((d) => [d.id, d]));
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      {view.dates.map((date) => (
        <section key={date} data-testid={`day-${date}`} className="rounded border border-slate-300 bg-white p-2">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">
            {date} {WEEKDAY_LABEL[weekdayIndex(date)]}
          </h2>
          {PERIODS.map((period) => (
            <div key={period} className="mb-2">
              <div className="text-xs font-semibold text-slate-700">{PERIOD_LABEL[period]}</div>
              <ul className="space-y-1">
                {view.rooms.map((room) => {
                  const slot = view.shifts.find(
                    (s) => s.date === date && s.period === period && s.roomId === room.id,
                  );
                  const doc = slot && slot.doctorId !== null ? docMap.get(slot.doctorId) : undefined;
                  return (
                    <li
                      key={room.id}
                      data-testid={`cell-${date}-${period}-${room.id}`}
                      className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-900"
                    >
                      <span className="text-slate-600">{room.name}</span>{" "}
                      <span className="font-medium">{doc ? `${doc.code} ${doc.name}` : "空缺"}</span>
                      {slot && (
                        <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-700">
                          {STATUS_LABEL[slot.status] ?? slot.status}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
