import { getWeekView } from "@/lib/repo";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const week = new URL(request.url).searchParams.get("week");
    const view = await getWeekView(week);
    return Response.json(view);
  } catch (e) {
    return jsonError(e);
  }
}
