import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { ActionItemList } from "@/components/home/ActionItemList";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { TabLink, TabNav } from "@/components/ui/TabNav";
import { getAccessPolicy, getCurrentUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n-server";
import { getActionItems } from "@/modules/dashboard/actions";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

/** Everything from the home "Needs your action" block, in full. */
export default async function NotificationsPage() {
  const { locale, t } = await getServerI18n();
  const user = await getCurrentUser();
  const items = await getActionItems(user, await getAccessPolicy(user));
  return (
    <>
      <PageHeader icon={Inbox} title={t("Notifications")} />
      <section className="panel px-4 pb-4">
        <TabNav>
          <TabLink href="/notifications" current count={items.length}>
            {t("All")}
          </TabLink>
        </TabNav>
        {items.length > 0 ? (
          <ActionItemList items={items} locale={locale} t={t} />
        ) : (
          <EmptyState variant="centered" icon={Inbox}>
            {t("You’re all caught up")}
          </EmptyState>
        )}
      </section>
    </>
  );
}
