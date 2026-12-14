import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { ActionItem } from "@/modules/dashboard/actions";

const kindLabel: Record<ActionItem["kind"], string> = {
  task: "Task",
  leave: "Leave request",
  expense: "Reimbursement",
  correction: "Time correction",
  one_on_one: "One-on-one",
  poll: "Poll",
  invitation: "Expired invitation",
};

/** Rows of the home "Needs your action" block and the notifications page. */
export function ActionItemList({
  items,
  locale,
  t,
}: {
  items: ActionItem[];
  locale: "uk" | "en";
  t: (key: string) => string;
}) {
  return (
    <div className="home-content-list">
      {items.map((item) => (
        <Link href={item.href} key={item.key}>
          <span>
            <strong>{item.title}</strong>
            <small>
              {t(kindLabel[item.kind])}
              {item.overdue && ` · ${t("Overdue")}`}
              {item.date &&
                ` · ${item.kind === "task" || item.kind === "one_on_one" ? `${t("Due")} ` : ""}${formatShortDate(item.date, locale)}`}
              {item.kind === "task" && !item.date && ` · ${t("No due date")}`}
            </small>
          </span>
          <ArrowUpRight size={15} />
        </Link>
      ))}
    </div>
  );
}

export function formatShortDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}
