import { ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getLeaveOverview } from "@/lib/data";
import { LeaveWorkspace } from "@/components/LeaveWorkspace";
import { getServerI18n } from "@/lib/i18n-server";

export const metadata: Metadata = { title: "Leave" };
export const dynamic = "force-dynamic";

export default async function LeavePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Links from the manager email: ?review=<id>&action=approve|reject.
  const query = await searchParams;
  const reviewId = Number(query.review);
  const reviewIntent =
    Number.isInteger(reviewId) &&
    reviewId > 0 &&
    (query.action === "approve" || query.action === "reject")
      ? {
          id: reviewId,
          action:
            query.action === "approve"
              ? ("approved" as const)
              : ("rejected" as const),
        }
      : null;
  const { t } = await getServerI18n();
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!user.employeeId) {
    return (
      <section className="panel forbidden-panel p-5">
        <PageHeader
          className="mb-0!"
          icon={ShieldAlert}
          title={t("Employee account required")}
          description={t(
            "Your authenticated account is not linked to an employee record.",
          )}
        />
      </section>
    );
  }
  const overview = await getLeaveOverview(user.employeeId, user);

  return (
    <LeaveWorkspace
      balances={overview.balances}
      requests={overview.requests}
      pending={overview.pending}
      holidays={overview.holidays}
      workDays={overview.workDays}
      canApprove={access.approveLeave}
      reviewIntent={reviewIntent}
    />
  );
}
