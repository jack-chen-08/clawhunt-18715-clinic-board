"use client";

import { useEffect, useMemo, useState } from "react";
import { PERIOD_LABEL, PERIODS, Period, WEEKDAY_LABEL } from "../src/domain/types";
import { addDays, weekdayIndex } from "../src/domain/week";
import { sortWaitlist } from "../src/domain/waitlist";

export interface DoctorRow {
  id: number;
  code: string;
  name: string;
  title: string;
  level: number;
}

export interface RoomRow {
  id: number;
  code: string;
  name: string;
}

export interface ShiftRow {
  id?: number;
  date: string;
  period: string;
  roomId: number;
  doctorId: number | null;
  status: string;
  version: number;
}

export interface WaitRow {
  id: number;
  date: string;
  period: Period;
  doctorId: number;
  level: number;
  createdAt: string;
  status: string;
}

export interface WeekViewData {
  weekStart: string;
  dates: string[];
  doctors: DoctorRow[];
  rooms: RoomRow[];
  shifts: ShiftRow[];
  waits: WaitRow[];
  leaves: Array<{ id: number; doctorId: number; date: string; period: string; reason: string }>;
}

interface SlotKey {
  date: string;
  period: Period;
  roomId: number;
}

const STATUS_LABEL: Record<string, string> = {
  CONFIRMED: "已确认",
  DRAFT: "草稿",
  VACANT: "空缺",
};

export default function ScheduleBoard({ initial }: { initial: WeekViewData }) {
  const [view, setView] = useState<WeekViewData>(initial);
  const [selected, setSelected] = useState<SlotKey | null>(null);
  const [drawer, setDrawer] = useState<{ date: string; period: Period } | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string>("");

  // 打开编辑区时把医生下拉置为当前值并接管焦点（键盘可达：Tab 到单元格 → Enter → 直接改医生）
  useEffect(() => {
    if (!selected) return;
    const slot = view.shifts.find(
      (s) => s.date === selected.date && s.period === selected.period && s.roomId === selected.roomId,
    );
    setPicked(slot && slot.doctorId !== null ? String(slot.doctorId) : "");
    const el = document.getElementById("doctor-select");
    if (el) el.focus();
  }, [selected, view.shifts]);

  const doctorMap = useMemo(() => new Map(view.doctors.map((d) => [d.id, d])), [view.doctors]);

  function slotOf(date: string, period: string, roomId: number): ShiftRow | undefined {
    return view.shifts.find((s) => s.date === date && s.period === period && s.roomId === roomId);
  }

  async function reload() {
    const res = await fetch(`/api/week?week=${view.weekStart}`, { cache: "no-store" });
    if (res.ok) setView(await res.json());
  }

  async function post(url: string, body: unknown, okText: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ kind: "error", text: `${res.status} ${data?.error?.code ?? "ERROR"}：${data?.error?.message ?? "操作失败"}` });
        return null;
      }
      setMessage({ kind: "ok", text: okText });
      await reload();
      return data;
    } catch (e) {
      setMessage({ kind: "error", text: String(e) });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function saveSlot(doctorId: number | null) {
    if (!selected) return;
    const slot = slotOf(selected.date, selected.period, selected.roomId);
    const body: Record<string, unknown> = {
      date: selected.date,
      period: selected.period,
      roomId: selected.roomId,
      doctorId,
      actor: "web-admin",
    };
    if (slot) body.expectedVersion = slot.version;
    const ok = await post("/api/shifts", body, doctorId === null ? "已清空该班次" : "已保存排班");
    if (ok) setSelected(null);
  }

  async function confirmSlot(id: number | undefined) {
    if (id === undefined) return;
    const ok = await post(`/api/shifts/${id}/confirm`, { actor: "web-admin" }, "草稿已审核确认");
    if (ok) setSelected(null);
  }

  async function submitLeave(doctorId: number, reason: string) {
    if (!drawer) return null;
    const data = await post(
      "/api/leaves",
      { doctorId, date: drawer.date, period: drawer.period, reason, actor: "web-admin" },
      "请假已登记",
    );
    if (data?.notification?.message) {
      setMessage({ kind: "ok", text: `${"请假已登记"}：${data.notification.message}` });
    }
    return data;
  }

  async function runRollover() {
    const ok = await post(
      "/api/rollover",
      { fromWeekStart: view.weekStart, seed: 20261222, actor: "web-admin" },
      "已生成下一周草稿",
    );
    if (ok) {
      const next = await fetch(`/api/week?week=${ok.weekStart}`, { cache: "no-store" });
      if (next.ok) setView(await next.json());
    }
  }

  function goWeek(delta: number) {
    const target = addDays(view.weekStart, delta * 7);
    window.location.href = `/schedule?week=${target}`;
  }

  const selectedSlot = selected ? slotOf(selected.date, selected.period, selected.roomId) : undefined;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button
          data-testid="nav-prev"
          onClick={() => goWeek(-1)}
          className="rounded border border-slate-400 bg-white px-3 py-1 text-sm text-slate-900"
        >
          上一周
        </button>
        <strong data-testid="week-title" className="text-base text-slate-900">
          周起始 {view.weekStart}
        </strong>
        <button
          data-testid="nav-next"
          onClick={() => goWeek(1)}
          className="rounded border border-slate-400 bg-white px-3 py-1 text-sm text-slate-900"
        >
          下一周
        </button>
        <button
          data-testid="rollover-btn"
          disabled={busy}
          onClick={runRollover}
          className="rounded bg-sky-800 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
        >
          生成下一周草稿
        </button>
        <a
          data-testid="export-link"
          href={`/api/export?week=${view.weekStart}`}
          className="rounded border border-sky-800 px-3 py-1 text-sm text-sky-900"
        >
          导出本周 CSV
        </a>
      </div>

      {message && (
        <p
          data-testid="banner"
          role="status"
          className={
            message.kind === "error"
              ? "mb-3 rounded border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900"
              : "mb-3 rounded border border-emerald-700 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
          }
        >
          {message.text}
        </p>
      )}

      {selected && (
        <div data-testid="editor" className="mb-3 rounded border border-sky-800 bg-white p-3">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">
            编辑班次：{selected.date} {PERIOD_LABEL[selected.period]} ·
            {view.rooms.find((r) => r.id === selected.roomId)?.name}
            {selectedSlot ? ` · v${selectedSlot.version}` : " · 新班次"}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-slate-900" htmlFor="doctor-select">
              医生
            </label>
            <select
              id="doctor-select"
              data-testid="doctor-select"
              value={picked}
              onChange={(e) => setPicked(e.target.value)}
              className="rounded border border-slate-400 bg-white px-2 py-1 text-sm text-slate-900"
            >
              <option value="">（空缺）</option>
              {view.doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} {d.name}（{d.title}）
                </option>
              ))}
            </select>
            <button
              data-testid="save-btn"
              disabled={busy}
              onClick={() => saveSlot(picked === "" ? null : Number(picked))}
              className="rounded bg-sky-800 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            >
              保存
            </button>
            <button
              data-testid="vacate-btn"
              disabled={busy || !selectedSlot}
              onClick={() => saveSlot(null)}
              className="rounded border border-slate-500 px-3 py-1 text-sm text-slate-900 disabled:opacity-50"
            >
              清空为空缺
            </button>
            {selectedSlot?.status === "DRAFT" && (
              <button
                data-testid="confirm-btn"
                disabled={busy}
                onClick={() => confirmSlot(selectedSlot.id)}
                className="rounded bg-emerald-800 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
              >
                审核确认
              </button>
            )}
            <button
              data-testid="editor-cancel"
              onClick={() => setSelected(null)}
              className="rounded border border-slate-400 px-3 py-1 text-sm text-slate-900"
            >
              取消
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {view.dates.map((date) => (
          <section key={date} data-testid={`day-${date}`} className="rounded border border-slate-300 bg-white p-2">
            <h2 className="mb-2 text-sm font-semibold text-slate-900">
              {date} {WEEKDAY_LABEL[weekdayIndex(date)]}
            </h2>
            {PERIODS.map((period) => (
              <div key={period} className="mb-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">{PERIOD_LABEL[period]}</span>
                  <button
                    data-testid={`open-waitlist-${date}-${period}`}
                    onClick={() => setDrawer({ date, period })}
                    className="rounded border border-sky-800 px-2 py-0.5 text-xs text-sky-900"
                  >
                    候补/请假
                  </button>
                </div>
                <ul className="space-y-1">
                  {view.rooms.map((room) => {
                    const slot = slotOf(date, period, room.id);
                    const doc = slot && slot.doctorId !== null ? doctorMap.get(slot.doctorId) : undefined;
                    const key = `cell-${date}-${period}-${room.id}`;
                    return (
                      <li key={room.id}>
                        <button
                          data-testid={key}
                          onClick={() => setSelected({ date, period, roomId: room.id })}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-left text-xs text-slate-900 hover:border-sky-700"
                        >
                          <span className="text-slate-600">{room.name}</span>{" "}
                          <span data-testid={`cell-doctor-${date}-${period}-${room.id}`} className="font-medium">
                            {doc ? `${doc.code} ${doc.name}` : "空缺"}
                          </span>
                          {slot && (
                            <span
                              data-testid={`cell-status-${date}-${period}-${room.id}`}
                              className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-700"
                            >
                              {STATUS_LABEL[slot.status] ?? slot.status}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>

      {drawer && (
        <WaitlistDrawer
          date={drawer.date}
          period={drawer.period}
          doctors={view.doctors}
          waits={view.waits}
          onClose={() => setDrawer(null)}
          onSubmitLeave={submitLeave}
          busy={busy}
        />
      )}
    </section>
  );
}

function WaitlistDrawer(props: {
  date: string;
  period: Period;
  doctors: DoctorRow[];
  waits: WaitRow[];
  onClose: () => void;
  onSubmitLeave: (doctorId: number, reason: string) => Promise<unknown>;
  busy: boolean;
}) {
  const { date, period, doctors, waits, onClose, onSubmitLeave, busy } = props;
  const [leaveDoctor, setLeaveDoctor] = useState<string>("");
  const [reason, setReason] = useState<string>("事假");
  const list = useMemo(
    () =>
      sortWaitlist(
        waits.filter((w) => w.date === date && w.period === period && w.status === "WAITING"),
      ),
    [waits, date, period],
  );
  const docMap = useMemo(() => new Map(doctors.map((d) => [d.id, d])), [doctors]);

  return (
    <aside
      data-testid="waitlist-drawer"
      className="fixed inset-y-0 right-0 w-full max-w-md overflow-y-auto border-l border-slate-400 bg-white p-4 shadow-xl"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900">
          {date} {PERIOD_LABEL[period]} · 候补队列与请假
        </h2>
        <button data-testid="drawer-close" onClick={onClose} className="rounded border border-slate-400 px-2 py-1 text-sm">
          关闭
        </button>
      </div>

      <h3 className="mb-1 text-sm font-semibold text-slate-900">候补顺序（等级高优先，同级先到先得）</h3>
      <ol data-testid="waitlist-list" className="mb-4 space-y-1">
        {list.length === 0 && <li className="text-sm text-slate-700">该班次暂无候补</li>}
        {list.map((w, i) => (
          <li
            key={w.id}
            data-testid={`waitlist-item-${i}`}
            className="rounded border border-slate-200 px-2 py-1 text-sm text-slate-900"
          >
            第 {i + 1} 位 · {docMap.get(w.doctorId)?.code} {docMap.get(w.doctorId)?.name} · 等级 {w.level} · 候补时间{" "}
            {w.createdAt.slice(11, 16)}
          </li>
        ))}
      </ol>

      <h3 className="mb-1 text-sm font-semibold text-slate-900">登记请假（自动腾空并触发候补补位）</h3>
      <div className="space-y-2">
        <label className="block text-sm text-slate-900" htmlFor="leave-doctor">
          请假医生
        </label>
        <select
          id="leave-doctor"
          data-testid="leave-doctor"
          value={leaveDoctor}
          onChange={(e) => setLeaveDoctor(e.target.value)}
          className="w-full rounded border border-slate-400 bg-white px-2 py-1 text-sm text-slate-900"
        >
          <option value="">请选择</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} {d.name}
            </option>
          ))}
        </select>
        <label className="block text-sm text-slate-900" htmlFor="leave-reason">
          事由
        </label>
        <input
          id="leave-reason"
          data-testid="leave-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded border border-slate-400 bg-white px-2 py-1 text-sm text-slate-900"
        />
        <button
          data-testid="leave-submit"
          disabled={busy || leaveDoctor === ""}
          onClick={() => {
            if (leaveDoctor === "") return;
            onSubmitLeave(Number(leaveDoctor), reason).then(() => setLeaveDoctor(""));
          }}
          className="rounded bg-sky-800 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
        >
          提交请假
        </button>
      </div>
    </aside>
  );
}
