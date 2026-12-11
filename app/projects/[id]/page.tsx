import { PageHeader } from "@/components/ui/PageHeader";
import { notFound } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { ProjectWorkspace } from "@/components/projects/ProjectWorkspace";
import { canManageProjects, getCurrentUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n-server";
import { getDateContext } from "@/modules/shared/date";
import {
  getAssignableEmployees,
  getTimeProjectDetail,
} from "@/modules/time/projects";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const user = await getCurrentUser();
  const allowed = await canManageProjects(user);
  const { t } = await getServerI18n();
  if (!allowed)
    return (
      <section className="panel forbidden-panel p-5">
        <PageHeader
          className="mb-0!"
          icon={ShieldAlert}
          title={t("Project manager access required")}
        />
      </section>
    );
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const requested = (await searchParams).month ?? "";
  const currentMonth = getDateContext().monthKey;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)
    ? requested
    : currentMonth;
  const [project, employees] = await Promise.all([
    getTimeProjectDetail(id, month),
    getAssignableEmployees(),
  ]);
  if (!project) notFound();
  return (
    <ProjectWorkspace
      project={project}
      employees={employees.map((employee) => ({
        ...employee,
        jobTitle: employee.jobTitle ?? undefined,
      }))}
      month={month}
      currentMonth={currentMonth}
    />
  );
}
