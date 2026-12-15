"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { GlobalLeaveRequestDialog } from "@/components/LeaveRequestDialog";
import {
  LeaveBalanceCard,
  LeaveForecastDrawer,
} from "@/components/leave/EmployeeLeaveTab";
import { Button } from "@/components/ui/Button";
import type { LeaveCard } from "@/modules/leave/cards";

/** The viewer's own leave balances, one type at a time. */
export function HomeLeaveCard({ cards }: { cards: LeaveCard[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [dialog, setDialog] = useState<"request" | "forecast" | null>(null);
  // A refresh may return fewer cards than before.
  const current = index % cards.length;
  const card = cards[current];
  if (!card) return null;
  const step = (delta: number) =>
    setIndex((current + delta + cards.length) % cards.length);

  return (
    <>
      <LeaveBalanceCard
        card={card}
        canRequest
        onRequest={() => setDialog("request")}
        onForecast={card.forecast ? () => setDialog("forecast") : undefined}
        headerEnd={
          cards.length > 1 && (
            <span className="ml-auto flex items-center gap-1 text-[length:var(--text-xs)] text-muted">
              <Button
                type="button"
                variant="icon"
                onClick={() => step(-1)}
                aria-label={t("Previous leave type")}
              >
                <ChevronLeft size={16} />
              </Button>
              <span aria-live="polite">
                {current + 1}/{cards.length}
              </span>
              <Button
                type="button"
                variant="icon"
                onClick={() => step(1)}
                aria-label={t("Next leave type")}
              >
                <ChevronRight size={16} />
              </Button>
            </span>
          )
        }
      />
      {dialog === "forecast" && card.forecast && (
        <LeaveForecastDrawer
          typeName={t(card.type.name)}
          current={card.forecast.current}
          next={card.forecast.next}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "request" && (
        <GlobalLeaveRequestDialog
          defaultLeaveTypeId={card.type.id}
          onClose={() => setDialog(null)}
          onSubmitted={() => {
            setDialog(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}
