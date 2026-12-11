import type { Metadata } from "next";
import { Clock3, ShieldAlert, UsersRound } from "lucide-react";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getActiveTimeProjects, getTimeOverview } from "@/lib/data";
import { TimeTracker } from "@/components/TimeTracker";
import { getServerI18n } from "@/lib/i18n-server";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Time" };

export const dynamic = "force-dynamic";

export default async function TimePage() {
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
  const employeeId = user.employeeId;
  const [overview, projects] = await Promise.all([
    getTimeOverview(employeeId),
    getActiveTimeProjects(employeeId),
  ]);

  return (
    <>
      <PageHeader
        icon={Clock3}
        title={t("My time")}
        actions={
          access.approveTime && (
            <div className="page-actions">
              <LinkButton variant="ghost" href="/time/team">
                <UsersRound size={16} /> {t("Team timesheets")}
              </LinkButton>
            </div>
          )
        }
      />
      <TimeTracker
        openEntry={overview.openEntry}
        openBreak={overview.openBreak}
        initialHistory={overview.history}
        initialBreaks={overview.breakHistory}
        absenceDays={overview.absenceDays}
        absenceAllocations={overview.absenceAllocations}
        initialSchedule={overview.schedule}
        initialDate={overview.date}
        initialTimeZone={overview.timeZone}
        periodLocked={overview.periodLocked}
        holidayDates={overview.holidayDates}
        projects={projects}
        projectNames={overview.projectNames}
      />
    </>
  );
}
