import { jsonError } from "@/lib/http";
import { listDoctors, listRooms } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [doctors, rooms] = await Promise.all([listDoctors(), listRooms()]);
    return Response.json({ doctors, rooms });
  } catch (e) {
    return jsonError(e);
  }
}
