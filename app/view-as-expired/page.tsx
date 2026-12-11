import { ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { ViewAsReturnButton } from "@/components/ViewAsReturnButton";
import { getServerI18n } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function ViewAsExpiredPage() {
  const { t } = await getServerI18n();
  return (
    <section className="panel forbidden-panel p-5" role="status">
      <PageHeader
        icon={ShieldAlert}
        title={t("Employee session ended")}
        description={t("Return to your account to continue working.")}
      />
      <ViewAsReturnButton />
    </section>
  );
}
