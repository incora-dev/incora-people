import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { ExpenseWorkspace } from "@/components/ExpenseWorkspace";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { hasOrganizationScope } from "@/lib/auth";
import { getReimbursementOverview } from "@/lib/data";
import { getServerI18n } from "@/lib/i18n-server";
import { canViewReimbursements } from "@/modules/reimbursements/access";

export const metadata: Metadata = { title: "Reimbursements" };
export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const { t } = await getServerI18n();
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!canViewReimbursements(access))
    return (
      <section className="panel forbidden-panel p-5">
        <PageHeader
          className="mb-0!"
          icon={ShieldAlert}
          title={t("Reimbursement access required")}
        />
      </section>
    );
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
  const data = await getReimbursementOverview(user.employeeId, user);
  return (
    <ExpenseWorkspace
      {...data}
      canApprove={
        access.approveExpenses &&
        (hasOrganizationScope(user) || user.role === "manager")
      }
    />
  );
}
