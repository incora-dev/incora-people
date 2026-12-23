import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getUnassignedAssets } from "@/modules/assets/queries";
import { canManageInventory } from "@/modules/inventory/domain";

/** Free laptops and monitors for the profile's assign dialog. */
export async function GET() {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  // Same guard as POST /api/inventory, which assigns them.
  if (!canManageInventory(user.role, access.manageInventory))
    return Response.json({ error: "Forbidden." }, { status: 403 });
  return Response.json(await getUnassignedAssets(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
