import { jsonError } from "@/lib/http";
import { getStats } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const week = new URL(request.url).searchParams.get("week");
    return Response.json(await getStats(week));
  } catch (e) {
    return jsonError(e);
  }
}
