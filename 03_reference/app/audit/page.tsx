import { listAudit } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const rows = await listAudit(100);
  return (
    <section>
      <h2 className="mb-3 text-base font-semibold text-slate-900">审计日志（最近 {rows.length} 条）</h2>
      <table data-testid="audit-table" className="w-full border border-slate-300 bg-white text-sm">
        <thead className="bg-slate-100 text-left">
          <tr>
            <th className="px-3 py-2">时间</th>
            <th className="px-3 py-2">操作</th>
            <th className="px-3 py-2">对象</th>
            <th className="px-3 py-2">对象主键</th>
            <th className="px-3 py-2">操作人</th>
            <th className="px-3 py-2">变更后</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-slate-200 align-top">
              <td className="px-3 py-2 whitespace-nowrap">{new Date(r.at).toLocaleString("zh-CN")}</td>
              <td className="px-3 py-2">{r.action}</td>
              <td className="px-3 py-2">{r.entity}</td>
              <td className="px-3 py-2">{r.entityId}</td>
              <td className="px-3 py-2">{r.actor}</td>
              <td className="px-3 py-2 text-xs text-slate-700">{r.after ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
