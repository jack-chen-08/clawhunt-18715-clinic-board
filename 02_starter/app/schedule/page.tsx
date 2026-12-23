// 只读排班页（R1 基线）
// TODO(R2): 候补队列与自动补位界面；跨周草稿生成与每人每周统计
// TODO(R3): 可编辑排班（键盘可达、对比度 ≥4.5）、审计日志页、CSV 导出
import Link from "next/link";
import LeaveForm from "../../components/LeaveForm";
import ScheduleTable from "../../components/ScheduleTable";
import { getWeekView } from "@/lib/repo";
import { addDays } from "@/domain/week";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: { week?: string } }) {
  const view = await getWeekView(searchParams.week ?? null);
  const prev = addDays(view.weekStart, -7);
  const next = addDays(view.weekStart, 7);
  return (
    <main className="mx-auto max-w-7xl p-4">
      <h1 className="mb-2 text-lg font-semibold text-slate-900">社区诊所排班表（只读）</h1>
      <div className="mb-3 flex items-center gap-3 text-sm">
        <Link className="rounded border border-slate-400 px-3 py-1 text-slate-900" href={`/schedule?week=${prev}`}>
          上一周
        </Link>
        <span className="font-medium text-slate-900">周起始 {view.weekStart}</span>
        <Link className="rounded border border-slate-400 px-3 py-1 text-slate-900" href={`/schedule?week=${next}`}>
          下一周
        </Link>
      </div>
      <LeaveForm doctors={view.doctors} weekStart={view.weekStart} />
      <ScheduleTable view={view} />
    </main>
  );
}
