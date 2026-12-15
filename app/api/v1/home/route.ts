import { getApiClientUser } from "@/lib/auth";
import {
  getClientHomeWork,
  getDashboardData,
} from "@/modules/dashboard/queries";

export async function GET(request: Request) {
  const clientUser = await getApiClientUser(request);
  if (!clientUser) {
    return Response.json(
      { error: "Client authentication is required." },
      { status: 401 },
    );
  }
  const [home, work] = await Promise.all([
    getDashboardData(clientUser.user),
    getClientHomeWork(clientUser.user),
  ]);
  const { upcomingAnniversaries, ...dashboard } = home;
  return Response.json({
    ...dashboard,
    anniversaries: upcomingAnniversaries,
    ...work,
  });
}
