import type { Metadata } from "next";
import { ShieldAlert, UsersRound } from "lucide-react";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getActiveTimeProjects, getTimeOverview } from "@/lib/data";
import { TimeTracker } from "@/components/TimeTracker";
import { getServerI18n } from "@/lib/i18n-server";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Time" };

export const dynamic = "force-dynamic";

export default async function TimePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const { month } = await searchParams;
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
    // A repeated ?month arrives as an array: show the current month then.
    getTimeOverview(employeeId, typeof month === "string" ? month : undefined),
    getActiveTimeProjects(employeeId),
  ]);

  return (
    <TimeTracker
      // The month's data arrive as initial state: remount on another month.
      key={overview.date.monthKey}
      openEntry={overview.openEntry}
      initialHistory={overview.history}
      initialBreaks={overview.breakHistory}
      absenceDays={overview.absenceDays}
      absenceAllocations={overview.absenceAllocations}
      leaveCodes={overview.leaveCodes}
      initialSchedule={overview.schedule}
      initialDate={overview.date}
      initialTimeZone={overview.timeZone}
      periodLocked={overview.periodLocked}
      holidayDates={overview.holidayDates}
      projects={projects}
      projectNames={overview.projectNames}
      pageHeader={{
        title: t("My time"),
        actions: access.approveTime && (
          <LinkButton variant="ghost" href="/time/team">
            <UsersRound size={16} /> {t("Team timesheets")}
          </LinkButton>
        ),
      }}
    />
  );
}
