import { jsonError } from "@/lib/http";
import { exportCsv } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const week = new URL(request.url).searchParams.get("week");
    const csv = await exportCsv(week);
    return new Response(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="schedule.csv"',
      },
    });
  } catch (e) {
    return jsonError(e);
  }
}
