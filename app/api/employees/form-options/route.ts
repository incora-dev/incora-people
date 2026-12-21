import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getOrgUnits, getReferenceValues } from "@/lib/data";
import { getEmployeeDefaults } from "@/modules/settings/system";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!access.managePeople) {
    return Response.json(
      { error: "HR administrator access required." },
      { status: 403 },
    );
  }
  const [orgUnits, referenceValues, defaults] = await Promise.all([
    getOrgUnits(),
    getReferenceValues(),
    getEmployeeDefaults(),
  ]);
  return Response.json({
    orgUnits,
    referenceValues,
    probationMonths: defaults.probationMonths,
  });
}
