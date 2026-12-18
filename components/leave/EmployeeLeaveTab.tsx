"use client";

import { useRouter } from "next/navigation";
import {
  useMemo,
  useState,
  type ComponentType,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  BriefcaseMedical,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  Handshake,
  History,
  Plane,
  Undo2,
  Minus,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { GlobalLeaveRequestDialog } from "@/components/LeaveRequestDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { DateField } from "@/components/ui/DateField";
import { FileField } from "@/components/ui/FileField";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Tabs } from "@/components/ui/Tabs";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import type {
  LeaveForecastPeriod,
  LeaveForecastRow,
} from "@/modules/leave/forecast";
import type { LeaveHistoryRow } from "@/modules/leave/history";
import { leaveCards, type LeaveCard } from "@/modules/leave/cards";
import type {
  EmployeeLeaveProfile,
  ProfileLeaveRequest,
  ProfileLeaveType,
} from "@/modules/leave/profile";
import { Tooltip } from "@/components/ui/Tooltip";

type IconType = ComponentType<{ size?: number }>;

const REQUESTS_PAGE_SIZE = 5;
const HISTORY_PAGE_SIZE = 10;

const STATUS_LABELS: Record<string, string> = {
  approved: "Approved",
  pending: "Awaiting",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

const HISTORY_KIND_LABELS: Record<LeaveHistoryRow["kind"], string> = {
  accrual: "Accrual",
  accrual_change: "Allowance change",
  adjustment: "Adjustment",
  usage: "Request",
  return: "Days returned",
  opening_usage: "Opening usage",
  reconciliation: "Balance reconciliation",
};

const LEAVE_TYPE_ICONS: Record<string, IconType> = {
  vacation: Plane,
  sick: BriefcaseMedical,
  unpaid: Handshake,
};

export function EmployeeLeaveTab({
  profile,
  canRequest,
  canWithdraw,
  canReview,
  canDelete,
  canAdjust,
  employeeId,
  employeeName,
  isSelf,
}: {
  profile: EmployeeLeaveProfile;
  /** The viewer may submit requests for this employee. */
  canRequest: boolean;
  /** The viewer may withdraw this employee's pending/approved requests. */
  canWithdraw: boolean;
  /** The viewer may approve or reject this employee's pending requests. */
  canReview: boolean;
  /** The viewer may delete requests that never changed a balance. */
  canDelete: boolean;
  /** The viewer may adjust balances manually (HR, Super Admin). */
  canAdjust: boolean;
  employeeId: number;
  employeeName: string;
  /** The viewer is this employee (requests are filed for themself). */
  isSelf: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [dialogTypeId, setDialogTypeId] = useState<number | null>(null);
  const [forecastTypeId, setForecastTypeId] = useState<number | null>(null);
  const [adjustTypeId, setAdjustTypeId] = useState<number | null>(null);
  const adjustType = profile.types.find((type) => type.id === adjustTypeId);
  const forecastType = profile.types.find((type) => type.id === forecastTypeId);
  const forecast =
    forecastTypeId === null ? undefined : profile.forecasts[forecastTypeId];
  const cards = leaveCards(profile);

  return (
    <div className="employee-leave-tab">
      <section
        className="employee-leave-cards"
        aria-label={t("Leave balances")}
      >
        {cards.map((card) => (
          <LeaveBalanceCard
            key={card.type.id}
            card={card}
            plain
            canRequest={canRequest}
            onRequest={() => setDialogTypeId(card.type.id)}
            onForecast={
              card.forecast ? () => setForecastTypeId(card.type.id) : undefined
            }
            onAdjust={
              canAdjust ? () => setAdjustTypeId(card.type.id) : undefined
            }
          />
        ))}
      </section>
      <LeaveRequestsCard
        requests={profile.requests}
        types={profile.types}
        canWithdraw={canWithdraw}
        canReview={canReview}
        canDelete={canDelete}
        isSelf={isSelf}
        onChanged={() => router.refresh()}
      />
      <LeaveHistoryCard
        profile={profile}
        defaultTypeId={
          cards.find((card) => card.type.code === "vacation")?.type.id ??
          profile.types[0]?.id ??
          0
        }
      />
      {forecastType && forecast && (
        <LeaveForecastDrawer
          typeName={t(forecastType.name)}
          current={forecast.current}
          next={forecast.next}
          onClose={() => setForecastTypeId(null)}
        />
      )}
      {adjustType && canAdjust && (
        <LeaveAdjustmentDialog
          employeeId={employeeId}
          type={adjustType}
          today={profile.today}
          onClose={() => setAdjustTypeId(null)}
          onSaved={() => {
            setAdjustTypeId(null);
            router.refresh();
          }}
        />
      )}
      {dialogTypeId !== null && canRequest && (
        <GlobalLeaveRequestDialog
          defaultLeaveTypeId={dialogTypeId}
          employeeId={isSelf ? undefined : employeeId}
          employeeName={isSelf ? undefined : employeeName}
          onClose={() => setDialogTypeId(null)}
          onSubmitted={() => {
            setDialogTypeId(null);
            router.refresh();
          }}
        />
      )}
      {profile.types.length === 0 && (
        <EmptyState>{t("No balance assigned.")}</EmptyState>
      )}
    </div>
  );
}

export function LeaveBalanceCard({
  card: { type, value },
  canRequest,
  onRequest,
  onForecast,
  onAdjust,
  headerEnd,
  plain,
}: {
  card: LeaveCard;
  canRequest: boolean;
  onRequest: () => void;
  /** Opens the projected balance; absent for types without a balance. */
  onForecast?: () => void;
  /** Opens the manual adjustment form; absent without the permission. */
  onAdjust?: () => void;
  /** Extra controls at the end of the header, such as card switching. */
  headerEnd?: ReactNode;
  /** Neutral line icon instead of the type's colour (profile Leave tab). */
  plain?: boolean;
}) {
  const { t } = useI18n();
  const isUnpaid = type.code === "unpaid";
  return (
    <article className="panel employee-leave-card">
      <header>
        <LeaveTypeIcon
          code={type.code}
          color={plain ? undefined : type.color}
        />
        <h3>{t(type.name)}</h3>
        {headerEnd}
      </header>
      <span className="employee-leave-card-label">
        {isUnpaid ? t("Used") : t("Available")}
      </span>
      <strong className="employee-leave-card-value">
        {formatDays(value)}
        <small>{t("d.")}</small>
      </strong>
      <footer>
        {canRequest && (
          <Button type="button" variant="ghost" onClick={onRequest}>
            {t("Create request")}
          </Button>
        )}
        {onForecast && (
          <Button
            type="button"
            variant="ghost"
            className="employee-leave-calendar"
            onClick={onForecast}
            aria-label={`${t("Projected balance")}: ${t(type.name)}`}
            tooltip={t("Projected balance")}
          >
            <CalendarClock size={16} />
          </Button>
        )}
        {onAdjust && (
          <span className="employee-leave-card-menu">
            <ActionMenu
              actions={[
                {
                  icon: Pencil,
                  label: t("Edit balance"),
                  onClick: onAdjust,
                  disabled: isUnpaid,
                  hint: isUnpaid
                    ? t("This leave type has no balance to adjust.")
                    : undefined,
                },
              ]}
            />
          </span>
        )}
      </footer>
    </article>
  );
}

/** Without a colour the icon is a bare line icon. */
function LeaveTypeIcon({ code, color }: { code: string; color?: string }) {
  const Resolved = LEAVE_TYPE_ICONS[code] ?? CalendarDays;
  return (
    <span
      className="employee-leave-type-icon"
      style={color ? { backgroundColor: `${color}1f`, color } : undefined}
      aria-hidden="true"
    >
      <Resolved size={color ? 16 : 18} />
    </span>
  );
}

function LeaveRequestsCard({
  requests,
  types,
  canWithdraw,
  canReview,
  canDelete,
  isSelf,
  onChanged,
}: {
  requests: ProfileLeaveRequest[];
  types: ProfileLeaveType[];
  canWithdraw: boolean;
  canReview: boolean;
  canDelete: boolean;
  /** The viewer owns these requests: their menu offers only Withdraw. */
  isSelf: boolean;
  onChanged: () => void;
}) {
  const { locale, t } = useI18n();
  const [typeFilter, setTypeFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [statusOverrides, setStatusOverrides] = useState<
    Record<number, string>
  >({});
  const [deletedIds, setDeletedIds] = useState<number[]>([]);
  const rows = useMemo(
    () =>
      requests
        .filter((item) => !deletedIds.includes(item.id))
        .map((item) =>
          statusOverrides[item.id]
            ? {
                ...item,
                status: statusOverrides[item.id],
                // An approval writes to the balance ledger right away.
                deletable:
                  statusOverrides[item.id] === "approved"
                    ? false
                    : item.deletable,
              }
            : item,
        )
        .filter(
          (item) =>
            typeFilter === "all" || String(item.leaveTypeId) === typeFilter,
        ),
    [deletedIds, requests, statusOverrides, typeFilter],
  );

  async function act(
    item: ProfileLeaveRequest,
    action: "approved" | "rejected" | "withdrawn",
  ) {
    setBusyId(item.id);
    setError("");
    try {
      const response = await fetch(`/api/leave/requests/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(t(result.error ?? "Could not update leave request."));
        return;
      }
      setStatusOverrides((current) => ({ ...current, [item.id]: action }));
      onChanged();
    } catch {
      setError(t("Could not update leave request."));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(item: ProfileLeaveRequest) {
    setBusyId(item.id);
    setError("");
    try {
      const response = await fetch(`/api/leave/requests/${item.id}`, {
        method: "DELETE",
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(t(result.error ?? "Could not delete leave request."));
        return;
      }
      setDeletedIds((current) => [...current, item.id]);
      onChanged();
    } catch {
      setError(t("Could not delete leave request."));
    } finally {
      setBusyId(null);
    }
  }

  /**
   * Withdraw is always listed; Delete too, except for the employee's own
   * requests. Unavailable items stay visible and say why.
   */
  function actionsFor(item: ProfileLeaveRequest): ActionMenuItem[] {
    const busy = busyId !== null;
    const withdrawReason = !canWithdraw
      ? t("You cannot withdraw this request.")
      : !["pending", "approved"].includes(item.status)
        ? t("Only pending or approved requests can be withdrawn.")
        : null;
    const deleteReason = !canDelete
      ? t("Only HR administrators can delete leave requests.")
      : !item.deletable
        ? t(
            "This request changed the balance. Withdraw it instead of deleting.",
          )
        : null;
    // Names the request, so a confirmation can never be about another row.
    const summary = `${t(item.typeName)} · ${formatShortDate(item.startDate, locale)} – ${formatShortDate(item.endDate, locale)} · ${formatDays(item.days)} ${t("d.")}`;
    const withdraw: ActionMenuItem = {
      icon: Undo2,
      label: t("Withdraw"),
      confirmTitle: `${t("Withdraw leave request")}?`,
      confirmText:
        item.status === "approved"
          ? `${summary}. ${t("The days will be returned to the balance.")}`
          : summary,
      onClick: () => act(item, "withdrawn"),
      disabled: busy || withdrawReason !== null,
      hint: withdrawReason ?? undefined,
    };
    if (isSelf) return [withdraw];
    return [
      withdraw,
      {
        icon: Trash2,
        label: t("Delete"),
        danger: true,
        confirmTitle: `${t("Delete leave request")}?`,
        confirmText: summary,
        onClick: () => remove(item),
        disabled: busy || deleteReason !== null,
        hint: deleteReason ?? undefined,
      },
    ];
  }

  const columns: DataTableColumn<ProfileLeaveRequest>[] = [
    {
      key: "type",
      header: "Absence type",
      // Shares of the width, so the columns spread evenly and still fit.
      grow: 2.6,
      minWidth: 180,
      exportValue: (item) => t(item.typeName),
      cell: (item) => (
        <span className="employee-leave-request-type">
          <LeaveTypeIcon code={item.typeCode} />
          {t(item.typeName)}
        </span>
      ),
    },
    {
      key: "period",
      header: "Period",
      grow: 2,
      minWidth: 200,
      sortValue: (item) => item.startDate,
      exportHeader: ["Start date", "End date"],
      exportValue: (item) => [item.startDate, item.endDate],
      cell: (item) =>
        `${formatShortDate(item.startDate, locale)} – ${formatShortDate(item.endDate, locale)}`,
    },
    {
      key: "days",
      header: "Quantity",
      grow: 1,
      minWidth: 100,
      exportHeader: "Days",
      exportValue: (item) => item.days,
      cell: (item) => `${formatDays(item.days)} ${dayUnit(locale)}`,
    },
    {
      key: "status",
      header: "Status",
      grow: 1.2,
      minWidth: 120,
      exportValue: (item) => t(STATUS_LABELS[item.status] ?? item.status),
      cell: (item) => (
        <Chip status={item.status}>
          {t(STATUS_LABELS[item.status] ?? item.status)}
        </Chip>
      ),
    },
    {
      key: "approval",
      header: "Approval",
      grow: 1.2,
      minWidth: 110,
      // The reviewer is named in the tooltip only.
      exportHeader: [],
      cell: (item) => <ApprovalMark request={item} />,
    },
    {
      key: "actions",
      // No visible title, as in the reference; buttons carry their labels.
      header: "",
      width: "max-content",
      align: "end" as const,
      // Not exported: buttons only.
      exportHeader: [],
      cell: (item: ProfileLeaveRequest) => (
        <span className="employee-leave-row-actions">
          {canReview && item.status === "pending" && (
            <>
              <Tooltip text={t("Reject leave request")}>
                <button
                  type="button"
                  className="employee-leave-review-button"
                  onClick={() => act(item, "rejected")}
                  aria-label={`${t("Reject leave request")}: ${t(item.typeName)}`}
                  disabled={busyId !== null}
                  aria-busy={busyId === item.id}
                >
                  <X size={15} />
                </button>
              </Tooltip>
              <Tooltip text={t("Approve leave request")}>
                <button
                  type="button"
                  className="employee-leave-review-button"
                  onClick={() => act(item, "approved")}
                  aria-label={`${t("Approve leave request")}: ${t(item.typeName)}`}
                  disabled={busyId !== null}
                  aria-busy={busyId === item.id}
                >
                  <Check size={15} />
                </button>
              </Tooltip>
            </>
          )}
          <ActionMenu actions={actionsFor(item)} />
        </span>
      ),
    },
  ];

  return (
    <section className="panel employee-leave-section">
      {error && <FormError className="form-message">{error}</FormError>}
      <DataTable
        rows={rows}
        sizeRows={requests}
        rowKey={(item) => item.id}
        columns={columns}
        ariaLabel={t("Requests")}
        paginationPosition="top"
        pageSize={REQUESTS_PAGE_SIZE}
        page={page}
        onPageChange={setPage}
        defaultSort={{ key: "period", direction: "desc" }}
        exportFileName="leave-requests"
        empty={{ icon: CalendarDays, text: t("No leave requests yet.") }}
        toolbar={({ exportMenu }) => (
          <header className="employee-leave-section-heading">
            <h2>
              <CalendarDays size={20} aria-hidden="true" />
              {t("Requests")}
            </h2>
            <div>
              <select
                className="employee-leave-select"
                aria-label={t("Absence type")}
                value={typeFilter}
                onChange={(event) => {
                  setTypeFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">{t("All")}</option>
                {types.map((type) => (
                  <option key={type.id} value={type.id}>
                    {t(type.name)}
                  </option>
                ))}
              </select>
              {exportMenu}
            </div>
          </header>
        )}
      />
    </section>
  );
}

function ApprovalMark({ request }: { request: ProfileLeaveRequest }) {
  const { t } = useI18n();
  const by = request.reviewerName ? `: ${request.reviewerName}` : "";
  const [Icon, label, tone] =
    request.status === "pending"
      ? [Clock, t("Awaiting approval"), "pending"]
      : request.status === "approved"
        ? [CircleCheck, `${t("Approved")}${by}`, "approved"]
        : request.status === "rejected"
          ? [CircleX, `${t("Rejected")}${by}`, "rejected"]
          : [CircleHelp, `${t("Withdrawn")}${by}`, "withdrawn"];
  return (
    <Tooltip text={label}>
      <span
        className={`employee-leave-approval ${tone}`}
        aria-label={label}
        role="img"
      >
        <Icon size={18} />
      </span>
    </Tooltip>
  );
}

function LeaveHistoryCard({
  profile,
  defaultTypeId,
}: {
  profile: EmployeeLeaveProfile;
  defaultTypeId: number;
}) {
  const { locale, t } = useI18n();
  const [year, setYear] = useState(profile.currentYear);
  const [typeId, setTypeId] = useState(defaultTypeId);
  const [page, setPage] = useState(1);
  const minYear = profile.years[0] ?? profile.currentYear;
  const maxYear = Math.max(
    profile.currentYear,
    profile.years[profile.years.length - 1] ?? profile.currentYear,
  );
  const history = profile.history[`${year}:${typeId}`];
  const rows = history?.rows ?? [];
  const adjustmentCount = rows.filter(
    (row) => row.kind === "adjustment",
  ).length;

  const columns: DataTableColumn<LeaveHistoryRow>[] = [
    {
      key: "date",
      header: "Date",
      minWidth: 110,
      exportValue: (row) => row.date,
      cell: (row) => formatFullDate(row.date, locale),
    },
    {
      key: "description",
      header: "Description",
      grow: 1,
      minWidth: 180,
      exportValue: (row) =>
        [
          t(HISTORY_KIND_LABELS[row.kind]),
          row.period ? `${row.period.startDate} – ${row.period.endDate}` : "",
          row.note ?? "",
        ]
          .filter(Boolean)
          .join(" · "),
      cell: (row) => (
        <span className="employee-leave-history-description">
          {t(HISTORY_KIND_LABELS[row.kind])}
          {row.period && (
            <small>
              {formatShortDate(row.period.startDate, locale)} –{" "}
              {formatShortDate(row.period.endDate, locale)}
            </small>
          )}
          {row.note && <small>{row.note}</small>}
          {row.attachmentFileId && (
            <a
              className="employee-leave-history-attachment"
              href={`/api/files/${row.attachmentFileId}`}
              target="_blank"
              rel="noreferrer"
            >
              <Paperclip size={13} /> {t("Attachment")}
            </a>
          )}
        </span>
      ),
    },
    {
      key: "used",
      header: "Used",
      align: "end",
      minWidth: 100,
      exportValue: (row) => (row.used ? row.used : null),
      // Typographic minus, matching the width of "+".
      cell: (row) => (row.used ? `−${formatDays(Math.abs(row.used))}` : "—"),
    },
    {
      key: "accrued",
      header: "Accrued",
      align: "end",
      minWidth: 100,
      exportValue: (row) => (row.accrued ? row.accrued : null),
      cell: (row) => (row.accrued ? `+${formatDays(row.accrued)}` : "—"),
    },
    {
      key: "balance",
      header: "Balance",
      align: "end",
      minWidth: 110,
      exportValue: (row) => row.balanceAfter,
      cell: (row) =>
        row.balanceAfter === null
          ? "—"
          : `${formatDays(row.balanceAfter)} ${dayUnit(locale)}`,
    },
  ];

  return (
    <section className="panel employee-leave-section">
      <DataTable
        rows={rows}
        rowKey={(row) => row.id}
        columns={columns}
        ariaLabel={t("History")}
        paginationPosition="top"
        pageSize={HISTORY_PAGE_SIZE}
        page={page}
        onPageChange={setPage}
        exportFileName={`leave-history-${year}`}
        empty={{
          icon: CalendarDays,
          text: t("No balance operations in this period."),
        }}
        toolbar={({ exportMenu }) => (
          <>
            <header className="employee-leave-section-heading">
              <h2>
                <History size={20} aria-hidden="true" />
                {t("History")}
              </h2>
              <div>
                <div
                  className="employee-leave-year"
                  role="group"
                  aria-label={t("Year")}
                >
                  <button
                    type="button"
                    aria-label={t("Previous year")}
                    disabled={year <= minYear}
                    onClick={() => {
                      setYear(year - 1);
                      setPage(1);
                    }}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <strong aria-live="polite">{year}</strong>
                  <button
                    type="button"
                    aria-label={t("Next year")}
                    disabled={year >= maxYear}
                    onClick={() => {
                      setYear(year + 1);
                      setPage(1);
                    }}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
                <select
                  className="employee-leave-select"
                  aria-label={t("Absence type")}
                  value={typeId}
                  onChange={(event) => {
                    setTypeId(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  {profile.types.map((type) => (
                    <option key={type.id} value={type.id}>
                      {t(type.name)}
                    </option>
                  ))}
                </select>
                {exportMenu}
              </div>
            </header>
            <dl className="employee-leave-totals">
              <div>
                <dt>{t("Total used")}</dt>
                <dd>
                  {formatDays(history?.totalUsed ?? 0)} {dayUnit(locale)}
                </dd>
              </div>
              <div>
                <dt>{t("Total adjustments")}</dt>
                <dd>{adjustmentCount}</dd>
              </div>
            </dl>
          </>
        )}
      />
    </section>
  );
}

function LeaveAdjustmentDialog({
  employeeId,
  type,
  today,
  onClose,
  onSaved,
}: {
  employeeId: number;
  type: ProfileLeaveType;
  today: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [amount, setAmount] = useState("0");
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const value = Number(amount.replace(",", "."));
  const valid =
    Number.isFinite(value) && value !== 0 && Number.isInteger(value * 2);

  function step(delta: number) {
    const current = Number.isFinite(value) ? value : 0;
    setAmount(String(Math.round((current + delta) * 2) / 2));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    form.set("leaveTypeId", String(type.id));
    form.set("amount", String(value));
    form.set("effectiveDate", date);
    try {
      const response = await fetch(
        `/api/employees/${employeeId}/leave-adjustments`,
        { method: "POST", body: form },
      );
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(t(result.error ?? "Could not save the adjustment."));
        setBusy(false);
        return;
      }
    } catch {
      setError(t("Could not save the adjustment."));
      setBusy(false);
      return;
    }
    onSaved();
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog compact-dialog employee-leave-adjustment-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-adjustment-title"
      >
        <DialogHeader
          title={
            <>
              {t(type.name)} {t("adjustment")}
            </>
          }
          titleId="leave-adjustment-title"
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <Field label={t("Amount")} className="span-two">
              <span className="employee-leave-amount">
                <input
                  inputMode="decimal"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  aria-describedby="leave-adjustment-hint"
                  required
                />
                <span className="employee-leave-amount-steps">
                  <button
                    type="button"
                    onClick={() => step(-0.5)}
                    aria-label={t("Decrease by half a day")}
                  >
                    <Minus size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(0.5)}
                    aria-label={t("Increase by half a day")}
                  >
                    <Plus size={16} />
                  </button>
                </span>
                <span className="employee-leave-amount-unit">{t("d.")}</span>
              </span>
              <small id="leave-adjustment-hint" className="muted">
                {t(
                  "Positive adds days, negative writes them off. Whole or half days.",
                )}
              </small>
            </Field>
            <div className="span-two">
              <DateField
                name="effectiveDateDisplay"
                label={t("Date")}
                value={date}
                required
                onValueChange={setDate}
              />
            </div>
            <Field label={t("Comment")} className="span-two">
              <textarea name="comment" rows={4} maxLength={500} />
            </Field>
            <div className="span-two">
              <FileField
                name="file"
                onFilesChange={(files) =>
                  setFileError(
                    files[0] ? (checkAttachment(files[0]) ?? "") : "",
                  )
                }
                label={t("Attachment")}
                hint={t("PDF, DOCX, JPEG, PNG or WebP · maximum 10 MB.")}
              />
            </div>
            {fileError && (
              <FormError className="span-two">{t(fileError)}</FormError>
            )}
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button
              type="submit"
              variant="primary"
              disabled={!valid || !date || busy || fileError !== ""}
            >
              {busy ? t("Saving…") : t("Save")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}

/** Same limits as the server (modules/files/storage.ts), checked on pick. */
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

/** Returns the translation key of the problem, or null when the file fits. */
function checkAttachment(file: File) {
  if (!ATTACHMENT_TYPES.has(file.type))
    return "Upload a PDF, DOCX, JPEG, PNG or WebP file.";
  if (file.size > MAX_ATTACHMENT_BYTES)
    return "The maximum file size is 10 MB.";
  return null;
}

const FORECAST_KIND_LABELS: Record<LeaveForecastRow["kind"], string> = {
  available: "Available balance",
  carry_over: "Carry-over",
  accrual: "With accrual",
  adjustment: "Adjustment",
  planned_usage: "Planned usage",
};

export function LeaveForecastDrawer({
  typeName,
  current,
  next,
  onClose,
}: {
  typeName: string;
  current: LeaveForecastPeriod;
  next: LeaveForecastPeriod;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const [periodKey, setPeriodKey] = useState<"current" | "next">("current");
  const period = periodKey === "current" ? current : next;
  const columns: DataTableColumn<LeaveForecastRow>[] = [
    {
      key: "date",
      header: "Accrual update",
      minWidth: 140,
      cell: (row) => formatLongDate(row.date, locale),
    },
    {
      key: "description",
      header: "Description",
      grow: 1,
      minWidth: 160,
      cell: (row) => t(FORECAST_KIND_LABELS[row.kind]),
    },
    {
      key: "accrued",
      header: "Accrued",
      align: "end",
      minWidth: 100,
      cell: (row) => (row.accrued === null ? "–" : formatSigned(row.accrued)),
    },
    {
      key: "balance",
      header: "Balance",
      align: "end",
      minWidth: 100,
      cell: (row) => `${formatDays(row.balance)} ${t("d.")}`,
    },
  ];
  return (
    <DialogBackdrop
      className="dialog-backdrop employee-leave-drawer-layer bg-transparent! backdrop-filter-none!"
      onClose={onClose}
      confirmWhenDirty={false}
    >
      <aside
        className="employee-leave-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-leave-drawer-title"
      >
        <header className="employee-leave-drawer-header">
          <h2 id="employee-leave-drawer-title">
            {t("Projected balance")}: {typeName}
          </h2>
          <Button
            type="button"
            variant="icon"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={19} />
          </Button>
        </header>
        <Tabs
          className="employee-leave-drawer-tabs"
          ariaLabel={t("Accrual period")}
          value={periodKey}
          onChange={setPeriodKey}
          items={(["current", "next"] as const).map((key) => ({
            value: key,
            id: `employee-leave-forecast-tab-${key}`,
            controls: "employee-leave-forecast-panel",
            label:
              key === "current"
                ? t("Current accrual period")
                : t("Next accrual period"),
          }))}
        />
        <div
          id="employee-leave-forecast-panel"
          role="tabpanel"
          aria-labelledby={`employee-leave-forecast-tab-${periodKey}`}
        >
          <div className="employee-leave-drawer-projection">
            <h3>
              {t("Projected balance")} (
              {formatLongDate(period.startDate, locale)} –{" "}
              {formatLongDate(period.endDate, locale)})
            </h3>
            <strong>
              {formatDays(period.projected)}
              {t("d.")}
            </strong>
          </div>
          <dl className="employee-leave-drawer-stats">
            <div>
              <dt>
                {periodKey === "current"
                  ? t("Available balance")
                  : t("Expected opening balance")}
              </dt>
              <dd>
                {formatDays(period.available)}
                {t("d.")}
              </dd>
            </div>
            <div>
              <dt>{t("Accrued")}</dt>
              <dd>
                {period.accrued === null
                  ? "–"
                  : `${formatSigned(period.accrued)}${t("d.")}`}
              </dd>
            </div>
          </dl>
          <div className="employee-leave-drawer-table">
            <DataTable
              rows={period.rows}
              rowKey={(row) => row.id}
              columns={columns}
              ariaLabel={t("Projected balance")}
              density="compact"
              pageSize={10}
            />
          </div>
        </div>
      </aside>
    </DialogBackdrop>
  );
}

function formatLongDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatDays(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

/** After a one-decimal number Ukrainian takes "дня" whatever the value. */
function dayUnit(locale: "uk" | "en") {
  return locale === "uk" ? "дня" : "days";
}

function formatSigned(value: number) {
  if (value === 0) return "0";
  return value > 0 ? `+${formatDays(value)}` : formatDays(value);
}

function formatShortDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatFullDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}
