"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  Download,
  Palmtree,
  Plus,
  Stethoscope,
  Undo2,
  WalletCards,
  X,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import {
  ConfirmActionDialog,
  DataTable,
} from "@/components/ui/DataTable/DataTable";
import type { DataTableColumn } from "@/components/ui/DataTable/types";
import { LeaveRequestDialog } from "@/components/LeaveRequestDialog";
import { formatCount } from "@/lib/i18n";
import { Button } from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";

type Balance = {
  id: number;
  leaveTypeId: number;
  code: string;
  name: string;
  color: string;
  allowance: number;
  used: number;
  adjustment: number;
};

type LeaveRequest = {
  id: number;
  employeeId: number;
  leaveTypeId: number;
  typeName: string;
  typeCode: string;
  color: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: string;
  reviewerEmail: string | null;
  createdAt: string;
};

type PendingLeave = {
  id: number;
  employeeId: number;
  employeeFirstName: string;
  employeeLastName: string;
  managerId: number | null;
  typeName: string;
  color: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: string;
};

export function LeaveWorkspace({
  balances,
  requests,
  pending,
  holidays,
  workDays,
  canApprove,
  readOnlyPreview = false,
  reviewIntent = null,
}: {
  balances: Balance[];
  requests: LeaveRequest[];
  pending: PendingLeave[];
  holidays: { date: string; name: string }[];
  workDays: string;
  canApprove: boolean;
  readOnlyPreview?: boolean;
  /** Approve/Reject chosen in the manager email; confirmed here first. */
  reviewIntent?: { id: number; action: "approved" | "rejected" } | null;
}) {
  const { locale, t } = useI18n();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [requestRows, setRequestRows] = useState(requests);
  const [approvalRows, setApprovalRows] = useState(pending);
  const [reviewBusyId, setReviewBusyId] = useState<number | null>(null);
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewError, setReviewError] = useState("");
  // The email link only preselects the action; nothing changes until the
  // manager confirms, because mail scanners open links on their own.
  const [emailIntent, setEmailIntent] = useState(() => {
    if (!reviewIntent) return null;
    const item = pending.find((row) => row.id === reviewIntent.id);
    return item && canApprove && !readOnlyPreview
      ? { item, action: reviewIntent.action }
      : null;
  });
  const [emailIntentMissing] = useState(
    () =>
      reviewIntent !== null &&
      !(
        canApprove &&
        !readOnlyPreview &&
        pending.some((row) => row.id === reviewIntent.id)
      ),
  );
  useEffect(() => {
    if (reviewIntent) window.history.replaceState(null, "", "/leave");
  }, [reviewIntent]);

  async function review(id: number, action: "approved" | "rejected") {
    setReviewBusyId(id);
    setReviewMessage("");
    setReviewError("");
    try {
      const response = await fetch(`/api/leave/requests/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setReviewError(t(result.error ?? "Could not update leave request."));
        return;
      }
      setApprovalRows((items) => items.filter((item) => item.id !== id));
      setReviewMessage(
        action === "approved"
          ? t("Leave request approved.")
          : t("Leave request rejected."),
      );
    } catch {
      setReviewError(t("Could not update leave request."));
    } finally {
      setReviewBusyId(null);
    }
  }

  async function withdraw(id: number) {
    const response = await fetch(`/api/leave/requests/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "withdrawn" }),
    });
    if (response.ok) {
      setRequestRows((items) =>
        items.map((item) =>
          item.id === id ? { ...item, status: "withdrawn" } : item,
        ),
      );
    }
  }

  const requestColumns = useMemo<DataTableColumn<LeaveRequest>[]>(
    () => [
      {
        key: "type",
        header: "Type",
        sortValue: (item) => t(item.typeName),
        cell: (item) => (
          <span className="leave-type-cell">
            <i style={{ background: item.color }} /> {t(item.typeName)}
          </span>
        ),
      },
      {
        key: "dates",
        header: "Dates",
        minWidth: 150,
        // ISO start dates sort in calendar order.
        sortValue: (item) => item.startDate,
        cell: (item) => formatDateRange(item.startDate, item.endDate, locale),
      },
      {
        key: "days",
        header: "Days",
        minWidth: 70,
        sortValue: (item) => item.days,
        cell: (item) => item.days,
      },
      {
        key: "status",
        header: "Status",
        sortValue: (item) => t(item.status.replace("_", " ")),
        cell: (item) => <Status value={item.status} />,
      },
    ],
    [locale, t],
  );

  return (
    <div className="leave-workspace">
      <section className="page-heading-row">
        <div>
          <h1>{t("Leave")}</h1>
          <p>{t("Balances, requests and manager approvals.")}</p>
        </div>
        <div className="page-actions">
          <LinkButton variant="ghost" href="/calendar">
            <CalendarDays size={16} /> {t("Team calendar")}
          </LinkButton>
          {!readOnlyPreview && (
            <Button variant="primary" onClick={() => setDialogOpen(true)}>
              <Plus size={16} /> {t("Request leave")}
            </Button>
          )}
        </div>
      </section>

      <section className="leave-balance-grid" id="balances">
        {balances.map((balance) => {
          const available =
            balance.allowance + balance.adjustment - balance.used;
          const Icon =
            balance.code === "vacation"
              ? Palmtree
              : balance.code === "sick"
                ? Stethoscope
                : WalletCards;
          return (
            <article className="leave-balance-card panel" key={balance.id}>
              <span
                className="leave-type-icon"
                style={{
                  backgroundColor: `${balance.color}18`,
                  color: balance.color,
                }}
              >
                <Icon size={19} />
              </span>
              <div>
                <span>{t(balance.name)}</span>
                <strong>
                  {available.toFixed(1)} <small>{t("days available")}</small>
                </strong>
              </div>
              {!readOnlyPreview && (
                <Button
                  variant="icon"
                  className="mini-calendar-button"
                  onClick={() => setDialogOpen(true)}
                  aria-label={`${t("Request leave")}: ${t(balance.name)}`}
                >
                  <CalendarDays size={15} />
                </Button>
              )}
            </article>
          );
        })}
      </section>

      <section className="panel data-panel" id="requests">
        <div className="data-panel-heading">
          <div>
            <h2>{t("My requests")}</h2>
            <span>
              {formatCount(
                locale,
                requestRows.length,
                { one: "запис", few: "записи", many: "записів" },
                { one: "record", many: "records" },
              )}
            </span>
          </div>
          {!readOnlyPreview && (
            <LinkButton native variant="ghost" href="/api/leave/export">
              <Download size={15} /> {t("Export")}
            </LinkButton>
          )}
        </div>
        <DataTable
          rows={requestRows}
          rowKey={(item) => item.id}
          columns={requestColumns}
          ariaLabel={t("My requests")}
          defaultSort={{ key: "dates", direction: "desc" }}
          empty={{ icon: CalendarDays, text: t("No leave requests yet.") }}
          rowActions={(item) =>
            !readOnlyPreview && ["pending", "approved"].includes(item.status)
              ? [
                  {
                    icon: Undo2,
                    label: t("Withdraw"),
                    danger: true,
                    onClick: () => withdraw(item.id),
                  },
                ]
              : []
          }
        />
      </section>

      {canApprove && (
        <section className="panel data-panel" id="approvals">
          <div className="data-panel-heading">
            <div>
              <h2>{t("Needs your approval")}</h2>
              <span>{t("Direct reports and HR scope")}</span>
            </div>
            <span className="count-pill">{approvalRows.length}</span>
          </div>
          {emailIntentMissing && (
            <p className="form-message error" role="alert">
              {t(
                "This request has already been reviewed or is not available to you.",
              )}
            </p>
          )}
          {reviewMessage && (
            <p className="form-message success" role="status">
              {reviewMessage}
            </p>
          )}
          {reviewError && (
            <p className="form-message error" role="alert">
              {reviewError}
            </p>
          )}
          {approvalRows.length === 0 ? (
            <EmptyState icon={Check}>{t("You’re all caught up.")}</EmptyState>
          ) : (
            <div className="approval-list compact-approvals">
              {approvalRows.map((item) => (
                <div className="approval-row" key={item.id}>
                  <span className="employee-person-cell">
                    <Avatar
                      size="sm"
                      firstName={item.employeeFirstName}
                      lastName={item.employeeLastName}
                    />
                    <span>
                      <strong>
                        {item.employeeFirstName} {item.employeeLastName}
                      </strong>
                      <small>
                        {t(item.typeName)} ·{" "}
                        {formatCount(
                          locale,
                          item.days,
                          { one: "день", few: "дні", many: "днів" },
                          { one: "day", many: "days" },
                        )}
                      </small>
                    </span>
                  </span>
                  <span className="approval-time">
                    {formatDateRange(item.startDate, item.endDate, locale)}
                  </span>
                  <span className="approval-actions">
                    <button
                      type="button"
                      onClick={() => review(item.id, "rejected")}
                      aria-label={`${t("Reject leave request")} ${item.employeeFirstName} ${item.employeeLastName} — ${t(item.typeName)}`}
                      title={t("Reject leave request")}
                      disabled={reviewBusyId !== null}
                      aria-busy={reviewBusyId === item.id}
                    >
                      <X size={15} />
                    </button>
                    <button
                      type="button"
                      className="approve"
                      onClick={() => review(item.id, "approved")}
                      aria-label={`${t("Approve leave request")} ${item.employeeFirstName} ${item.employeeLastName} — ${t(item.typeName)}`}
                      title={t("Approve leave request")}
                      disabled={reviewBusyId !== null}
                      aria-busy={reviewBusyId === item.id}
                    >
                      <Check size={15} />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {emailIntent && (
        <ConfirmActionDialog
          action={{
            icon: emailIntent.action === "approved" ? Check : X,
            label:
              emailIntent.action === "approved" ? t("Approve") : t("Reject"),
            danger: emailIntent.action === "rejected",
            confirmTitle:
              emailIntent.action === "approved"
                ? `${t("Approve leave request")}?`
                : `${t("Reject leave request")}?`,
            confirmText: `${emailIntent.item.employeeFirstName} ${emailIntent.item.employeeLastName} · ${t(emailIntent.item.typeName)} · ${formatDateRange(emailIntent.item.startDate, emailIntent.item.endDate, locale)}`,
          }}
          onCancel={() => setEmailIntent(null)}
          onConfirm={() => {
            const { item, action } = emailIntent;
            setEmailIntent(null);
            void review(item.id, action);
          }}
        />
      )}
      {dialogOpen && !readOnlyPreview && (
        <LeaveRequestDialog
          balances={balances}
          holidays={holidays}
          workDays={workDays}
          onClose={() => setDialogOpen(false)}
          readOnlyPreview={readOnlyPreview}
        />
      )}
    </div>
  );
}

function Status({ value }: { value: string }) {
  const { t } = useI18n();
  return <Chip status={value}>{t(value.replace("_", " "))}</Chip>;
}

function formatDateRange(start: string, end: string, locale: "uk" | "en") {
  const format = new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "numeric",
    month: "short",
  });
  return `${format.format(new Date(`${start}T12:00:00Z`))} – ${format.format(new Date(`${end}T12:00:00Z`))}`;
}
