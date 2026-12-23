import { jsonError, readJson } from "@/lib/http";
import { listLeaves, recordLeave } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ leaves: await listLeaves() });
  } catch (e) {
    return jsonError(e);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const result = await recordLeave({
      doctorId: Number(body.doctorId),
      date: String(body.date ?? ""),
      period: String(body.period ?? ""),
      reason: typeof body.reason === "string" ? body.reason : "请假",
      actor: typeof body.actor === "string" ? body.actor : undefined,
    });
    return Response.json(result, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
