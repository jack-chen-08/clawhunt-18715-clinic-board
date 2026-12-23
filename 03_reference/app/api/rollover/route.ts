import { jsonError, readJson } from "@/lib/http";
import { rollover } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    let body: Record<string, unknown> = {};
    try {
      body = await readJson(request);
    } catch {
      /* 允许空请求体，按当前周推导下一周 */
    }
    const result = await rollover({
      fromWeekStart: typeof body.fromWeekStart === "string" ? body.fromWeekStart : null,
      seed: body.seed === undefined ? undefined : Number(body.seed),
      actor: typeof body.actor === "string" ? body.actor : undefined,
    });
    return Response.json(result, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
