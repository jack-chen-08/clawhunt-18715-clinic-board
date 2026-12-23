"use client";

// 请假录入（R1 基线）：只登记请假并腾空班次，不做候补补位（R2 待补）
import { useState } from "react";

export interface Props {
  doctors: Array<{ id: number; code: string; name: string }>;
  weekStart: string;
}

export default function LeaveForm({ doctors, weekStart }: Props) {
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(weekStart);
  const [period, setPeriod] = useState("AM");
  const [reason, setReason] = useState("事假");
  const [message, setMessage] = useState("");

  async function submit() {
    setMessage("");
    const res = await fetch("/api/leaves", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ doctorId: Number(doctorId), date, period, reason, actor: "web-admin" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(`${res.status} ${data?.error?.code ?? "ERROR"}：${data?.error?.message ?? "提交失败"}`);
      return;
    }
    setMessage(`已登记请假：${date} ${period}（班次已腾空）`);
    window.location.reload();
  }

  return (
    <div data-testid="leave-form" className="mb-3 flex flex-wrap items-end gap-2 rounded border border-slate-300 bg-white p-3">
      <div>
        <label className="block text-xs text-slate-700" htmlFor="leave-doctor">
          医生
        </label>
        <select
          id="leave-doctor"
          value={doctorId}
          onChange={(e) => setDoctorId(e.target.value)}
          className="rounded border border-slate-400 bg-white px-2 py-1 text-sm text-slate-900"
        >
          <option value="">请选择</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} {d.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-xs text-slate-700" htmlFor="leave-date">
          日期
        </label>
        <input
          id="leave-date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded border border-slate-400 bg-white px-2 py-1 text-sm text-slate-900"
        />
      </div>
      <div>
        <label className="block text-xs text-slate-700" htmlFor="leave-period">
          时段
        </label>
        <select
          id="leave-period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="rounded border border-slate-400 bg-white px-2 py-1 text-sm text-slate-900"
        >
          <option value="AM">上午</option>
          <option value="PM">下午</option>
          <option value="NIGHT">夜班</option>
        </select>
      </div>
      <div>
        <label className="block text-xs text-slate-700" htmlFor="leave-reason">
          事由
        </label>
        <input
          id="leave-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="rounded border border-slate-400 bg-white px-2 py-1 text-sm text-slate-900"
        />
      </div>
      <button
        data-testid="leave-submit"
        disabled={doctorId === ""}
        onClick={submit}
        className="rounded bg-sky-800 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
      >
        登记请假
      </button>
      {message && <p className="w-full text-sm text-slate-900">{message}</p>}
    </div>
  );
}
