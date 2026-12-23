import ScheduleBoard from "../../components/ScheduleBoard";
import { getWeekView } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function SchedulePage({ searchParams }: { searchParams: { week?: string } }) {
  const view = await getWeekView(searchParams.week ?? null);
  return <ScheduleBoard initial={JSON.parse(JSON.stringify(view))} />;
}
