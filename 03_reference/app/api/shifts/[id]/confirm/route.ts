import { jsonError, readJson } from "@/lib/http";
import { confirmShift } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    let actor: string | undefined;
    try {
      const body = await readJson(request);
      actor = typeof body.actor === "string" ? body.actor : undefined;
    } catch {
      /* 允许空请求体 */
    }
    const shift = await confirmShift(Number(params.id), actor);
    return Response.json({ shift });
  } catch (e) {
    return jsonError(e);
  }
}
