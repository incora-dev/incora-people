import { PageHeader } from "@/components/ui/PageHeader";
import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { OneOnOneWorkspace } from "@/components/one-on-one/OneOnOneWorkspace";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n-server";
import { getOneOnOneWorkspace } from "@/modules/one-on-one/queries";
export const metadata: Metadata = { title: "One-on-one" };
export const dynamic = "force-dynamic";
export default async function OneOnOnePage() {
  const user = await getCurrentUser();
  const access = await getAccessPolicy(user);
  if (!access.managePeople) {
    const { t } = await getServerI18n();
    return (
      <section className="panel forbidden-panel p-5">
        <PageHeader
          className="mb-0!"
          icon={ShieldAlert}
          title={t("HR access required")}
        />
      </section>
    );
  }
  return (
    <OneOnOneWorkspace
      {...await getOneOnOneWorkspace(user, access)}
      canManageHr={access.managePeople}
    />
  );
}
