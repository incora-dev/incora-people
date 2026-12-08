import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditEvents, leaveBalances } from "@/db/schema";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";

const BALANCE_CHANGED_ERROR =
  "This balance was adjusted in the meantime. Reload and try again.";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!(await getAccessPolicy(user)).manageSettings) {
    return Response.json(
      { error: "Settings administrator access required." },
      { status: 403 },
    );
  }
  const { id } = await params;
  const balanceId = Number(id);
  const body = (await request.json()) as Record<string, unknown>;
  const allowance = Math.max(0, Number(body.allowance));
  const adjustment = Number(body.adjustment);
  // Manual adjustments from employee profiles add to this total, so the
  // form must say which total it edited (optimistic concurrency).
  const expectedAdjustment = Number(body.expectedAdjustment);
  if (
    !Number.isFinite(allowance) ||
    !Number.isFinite(adjustment) ||
    body.expectedAdjustment === undefined ||
    !Number.isFinite(expectedAdjustment)
  ) {
    return Response.json(
      { error: "Enter valid balance values." },
      { status: 400 },
    );
  }
  const [balance] = await getDb()
    .update(leaveBalances)
    .set({ allowance, adjustment, updatedAt: new Date().toISOString() })
    .where(
      and(
        eq(leaveBalances.id, balanceId),
        eq(leaveBalances.adjustment, expectedAdjustment),
      ),
    )
    .returning();
  if (!balance) {
    const [exists] = await getDb()
      .select({ id: leaveBalances.id })
      .from(leaveBalances)
      .where(eq(leaveBalances.id, balanceId))
      .limit(1);
    return exists
      ? Response.json({ error: BALANCE_CHANGED_ERROR }, { status: 409 })
      : Response.json({ error: "Balance not found." }, { status: 404 });
  }
  await getDb()
    .insert(auditEvents)
    .values({
      actorEmail: user.email,
      impersonatorEmail: user.previewActorEmail ?? null,
      action: "settings.leave_balance_updated",
      entityType: "leave_balance",
      entityId: String(balanceId),
      details: `Allowance ${allowance}, adjustment ${adjustment}`,
    });
  return Response.json({ balance });
}
