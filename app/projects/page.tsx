import { ShieldAlert } from "lucide-react";
import { TimeProjectSettings } from "@/components/admin/TimeProjectSettings";
import { canManageProjects, getCurrentUser } from "@/lib/auth";
import { listTimeProjects } from "@/modules/time/projects";
import { getServerI18n } from "@/lib/i18n-server";
import { PageHeader } from "@/components/ui/PageHeader";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const user = await getCurrentUser();
  const allowed = await canManageProjects(user);
  const { t } = await getServerI18n();
  if (!allowed)
    return (
      <section className="panel forbidden-panel">
        <ShieldAlert />
        <h1>{t("Project manager access required")}</h1>
      </section>
    );
  const projects = await listTimeProjects();
  return (
    <>
      <PageHeader title={t("Time projects")} />
      <TimeProjectSettings projects={projects} />
    </>
  );
}
