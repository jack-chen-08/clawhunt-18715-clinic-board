import { jsonError } from "@/lib/http";
import { listAudit } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const limit = Number(new URL(request.url).searchParams.get("limit") ?? 100);
    const rows = await listAudit(Number.isFinite(limit) && limit > 0 ? Math.min(limit, 500) : 100);
    return Response.json({ audit: rows });
  } catch (e) {
    return jsonError(e);
  }
}
