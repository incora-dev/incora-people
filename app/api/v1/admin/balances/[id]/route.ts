import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditEvents, leaveBalances } from "@/db/schema";
import { getAccessPolicy, getApiClientUser } from "@/lib/auth";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const client = await getApiClientUser(request);
  if (!client)
    return Response.json(
      { error: "Client authentication is required." },
      { status: 401 },
    );
  if (!(await getAccessPolicy(client.user)).manageSettings)
    return Response.json(
      { error: "Settings administrator access required." },
      { status: 403 },
    );
  const { id } = await params;
  const balanceId = Number(id);
  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const allowance = Math.max(0, Number(body.allowance));
  const adjustment = Number(body.adjustment);
  // Optional for older mobile builds; when sent, a concurrent profile
  // adjustment makes the save fail instead of being overwritten.
  const expectedAdjustment =
    body.expectedAdjustment === undefined
      ? null
      : Number(body.expectedAdjustment);
  if (
    !Number.isInteger(balanceId) ||
    !Number.isFinite(allowance) ||
    !Number.isFinite(adjustment) ||
    (expectedAdjustment !== null && !Number.isFinite(expectedAdjustment))
  )
    return Response.json(
      { error: "Enter valid balance values." },
      { status: 400 },
    );
  const [balance] = await getDb()
    .update(leaveBalances)
    .set({ allowance, adjustment, updatedAt: new Date().toISOString() })
    .where(
      expectedAdjustment === null
        ? eq(leaveBalances.id, balanceId)
        : and(
            eq(leaveBalances.id, balanceId),
            eq(leaveBalances.adjustment, expectedAdjustment),
          ),
    )
    .returning();
  if (!balance) {
    if (expectedAdjustment !== null) {
      const [exists] = await getDb()
        .select({ id: leaveBalances.id })
        .from(leaveBalances)
        .where(eq(leaveBalances.id, balanceId))
        .limit(1);
      if (exists)
        return Response.json(
          {
            error:
              "This balance was adjusted in the meantime. Reload and try again.",
          },
          { status: 409 },
        );
    }
    return Response.json({ error: "Balance not found." }, { status: 404 });
  }
  await getDb()
    .insert(auditEvents)
    .values({
      actorEmail: client.user.email,
      impersonatorEmail: client.user.previewActorEmail ?? null,
      action: "settings.leave_balance_updated",
      entityType: "leave_balance",
      entityId: String(balanceId),
      details: `Allowance ${allowance}, adjustment ${adjustment} via mobile`,
    });
  return Response.json({ balance });
}
