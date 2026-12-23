import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// 健康检查：顺带点一遍 7 张表的行数，客户首轮验收第一步就看它
export async function GET() {
  const [doctors, rooms, shifts, waitlist, leaves, audit, notifications] = await Promise.all([
    prisma.doctor.count(),
    prisma.room.count(),
    prisma.shift.count(),
    prisma.waitlistEntry.count(),
    prisma.leave.count(),
    prisma.auditLog.count(),
    prisma.notification.count(),
  ]);
  return Response.json({
    ok: true,
    status: "ok",
    tables: 7,
    counts: { doctors, rooms, shifts, waitlist, leaves, audit, notifications },
    ts: new Date().toISOString(),
  });
}
