import { jsonError, readJson } from "@/lib/http";
import { saveShift } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const saved = await saveShift({
      date: String(body.date ?? ""),
      period: String(body.period ?? ""),
      roomId: Number(body.roomId),
      doctorId: body.doctorId === null || body.doctorId === undefined ? null : Number(body.doctorId),
      expectedVersion: body.expectedVersion === undefined ? undefined : Number(body.expectedVersion),
      actor: typeof body.actor === "string" ? body.actor : undefined,
    });
    return Response.json({ shift: saved }, { status: 200 });
  } catch (e) {
    return jsonError(e);
  }
}
