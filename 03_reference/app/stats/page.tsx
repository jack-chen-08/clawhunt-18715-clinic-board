import { getStats } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function StatsPage({ searchParams }: { searchParams: { week?: string } }) {
  const stats = await getStats(searchParams.week ?? null);
  return (
    <section>
      <h2 className="mb-1 text-base font-semibold text-slate-900">
        每人每周班次数（周起始 {stats.weekStart}）
      </h2>
      <p className="mb-3 text-sm text-slate-700">
        合计已排班次 {stats.totalShifts} 个，空缺 {stats.vacantShifts} 个；连续夜班人员：
        {stats.consecutiveNightDoctors.length === 0 ? "无" : stats.consecutiveNightDoctors.join("、")}
      </p>
      <table data-testid="stats-table" className="w-full max-w-2xl border border-slate-300 bg-white text-sm">
        <thead className="bg-slate-100 text-left">
          <tr>
            <th className="px-3 py-2">工号</th>
            <th className="px-3 py-2">姓名</th>
            <th className="px-3 py-2">职称</th>
            <th className="px-3 py-2">班次</th>
            <th className="px-3 py-2">夜班</th>
          </tr>
        </thead>
        <tbody>
          {stats.rows.map((r) => (
            <tr key={r.doctorId} className="border-t border-slate-200">
              <td className="px-3 py-2">{r.code}</td>
              <td className="px-3 py-2">{r.name}</td>
              <td className="px-3 py-2">{r.title}</td>
              <td className="px-3 py-2" data-testid={`stat-${r.code}-shifts`}>
                {r.shifts}
              </td>
              <td className="px-3 py-2" data-testid={`stat-${r.code}-nights`}>
                {r.nights}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
