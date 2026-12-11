import { PageHeader } from "@/components/ui/PageHeader";
import { ShieldAlert } from "lucide-react";
import { TimeProjectSettings } from "@/components/admin/TimeProjectSettings";
import { canManageProjects, getCurrentUser } from "@/lib/auth";
import { listTimeProjects } from "@/modules/time/projects";
import { getServerI18n } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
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
  const projects = await listTimeProjects();
  return <TimeProjectSettings projects={projects} title={t("Time projects")} />;
}
