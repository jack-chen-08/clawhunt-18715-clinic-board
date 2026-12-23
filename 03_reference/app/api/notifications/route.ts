import { jsonError } from "@/lib/http";
import { listNotifications } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const limit = Number(new URL(request.url).searchParams.get("limit") ?? 50);
    const rows = await listNotifications(Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : 50);
    return Response.json({ notifications: rows });
  } catch (e) {
    return jsonError(e);
  }
}
