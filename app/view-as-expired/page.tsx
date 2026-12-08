import { ViewAsReturnButton } from "@/components/ViewAsReturnButton";
import { getServerI18n } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

export default async function ViewAsExpiredPage() {
  const { t } = await getServerI18n();
  return (
    <section className="panel forbidden-panel" role="status">
      <h1>{t("Employee session ended")}</h1>
      <p>{t("Return to your account to continue working.")}</p>
      <ViewAsReturnButton />
    </section>
  );
}
