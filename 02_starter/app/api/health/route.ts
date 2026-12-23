import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const doctors = await prisma.doctor.count();
  return Response.json({ status: "ok", doctors, ts: new Date().toISOString() });
}
