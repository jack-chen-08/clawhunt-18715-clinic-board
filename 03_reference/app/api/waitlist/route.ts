import { jsonError, readJson } from "@/lib/http";
import { addWaitlist, listWaitlist } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const rows = await listWaitlist(params.get("date"), params.get("period"));
    return Response.json({ waitlist: rows });
  } catch (e) {
    return jsonError(e);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const entry = await addWaitlist({
      doctorId: Number(body.doctorId),
      date: String(body.date ?? ""),
      period: String(body.period ?? ""),
      actor: typeof body.actor === "string" ? body.actor : undefined,
    });
    return Response.json({ entry }, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
