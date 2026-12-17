"use client";

import { useState, type ReactNode } from "react";
import { History } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { Tooltip } from "@/components/ui/Tooltip";

export type HistoryRow = {
  key: string;
  /** The record in force now: marked with a green dot. */
  current: boolean;
  /** Formatted cell text by column key. */
  cells: Record<string, string>;
};

/**
 * Card whose history button shows or hides a table of earlier records under
 * the card's content. Without rows there is no button.
 */
export function HistoryCard({
  title,
  icon,
  actions,
  historyLabel,
  columns,
  rows,
  children,
}: {
  title: string;
  icon: ReactNode;
  /** Other header buttons, after the history button. */
  actions?: ReactNode;
  /** Translation key of the button's tooltip and the table's name. */
  historyLabel: string;
  /** Translation keys of the headers by column key; the first holds the dot. */
  columns: { key: string; header: string; align?: "end" }[];
  rows: HistoryRow[];
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Card
      title={title}
      icon={icon}
      actions={
        <>
          {rows.length > 0 && (
            <Button
              type="button"
              variant="icon"
              onClick={() => setOpen(!open)}
              aria-label={t(historyLabel)}
              aria-pressed={open}
              tooltip={t(historyLabel)}
            >
              <History size={16} />
            </Button>
          )}
          {actions}
        </>
      }
    >
      {children}
      {open && rows.length > 0 && (
        <DataTable
          rows={rows}
          rowKey={(row) => row.key}
          ariaLabel={t(historyLabel)}
          pageSize={false}
          columns={columns.map((column, index) => ({
            key: column.key,
            header: column.header,
            align: column.align,
            cell: (row: HistoryRow) =>
              index === 0 ? (
                <span className="inline-flex items-center gap-2">
                  {row.cells[column.key]}
                  {row.current && (
                    <Tooltip text={t("Current")}>
                      <span className="size-2 rounded-full bg-success-text">
                        <span className="sr-only">{t("Current")}</span>
                      </span>
                    </Tooltip>
                  )}
                </span>
              ) : (
                row.cells[column.key] || "—"
              ),
          }))}
        />
      )}
    </Card>
  );
}
