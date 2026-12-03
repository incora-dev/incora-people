"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type FormEvent,
  type KeyboardEvent,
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
  Ellipsis,
  Handshake,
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
import {
  ConfirmActionDialog,
  DataTable,
} from "@/components/ui/DataTable/DataTable";
import type {
  DataTableColumn,
  DataTableRowAction,
} from "@/components/ui/DataTable/types";
import { DialogBackdrop } from "@/components/ui/DialogBackdrop";
import { DateField } from "@/components/ui/DateField";
import { FileField } from "@/components/ui/FileField";
import { useDismissibleLayer } from "@/components/ui/useDismissibleLayer";
import type {
  LeaveForecastPeriod,
  LeaveForecastRow,
} from "@/modules/leave/forecast";
import type { LeaveHistoryRow } from "@/modules/leave/history";
import type {
  EmployeeLeaveProfile,
  ProfileLeaveRequest,
  ProfileLeaveType,
} from "@/modules/leave/profile";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";

type IconType = ComponentType<{ size?: number }>;

const CARD_TYPES = ["vacation", "sick", "unpaid"] as const;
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
  const cardTypes = CARD_TYPES.flatMap((code) => {
    const type = profile.types.find((item) => item.code === code);
    return type ? [type] : [];
  });

  return (
    <div className="employee-leave-tab">
      <section
        className="employee-leave-cards"
        aria-label={t("Leave balances")}
      >
        {cardTypes.map((type) => (
          <LeaveBalanceCard
            key={type.id}
            type={type}
            profile={profile}
            canRequest={canRequest}
            onRequest={() => setDialogTypeId(type.id)}
            onForecast={
              profile.forecasts[type.id]
                ? () => setForecastTypeId(type.id)
                : undefined
            }
            onAdjust={canAdjust ? () => setAdjustTypeId(type.id) : undefined}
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
          cardTypes.find((type) => type.code === "vacation")?.id ??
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
        <EmptyState as="p" variant="boxed">
          {t("No balance assigned.")}
        </EmptyState>
      )}
    </div>
  );
}

function LeaveBalanceCard({
  type,
  profile,
  canRequest,
  onRequest,
  onForecast,
  onAdjust,
}: {
  type: ProfileLeaveType;
  profile: EmployeeLeaveProfile;
  canRequest: boolean;
  onRequest: () => void;
  /** Opens the projected balance; absent for types without a balance. */
  onForecast?: () => void;
  /** Opens the manual adjustment form; absent without the permission. */
  onAdjust?: () => void;
}) {
  const { t } = useI18n();
  const isUnpaid = type.code === "unpaid";
  const balance = profile.balances.find(
    (item) => item.leaveTypeId === type.id && item.year === profile.currentYear,
  );
  const value = isUnpaid
    ? (profile.history[`${profile.currentYear}:${type.id}`]?.totalUsed ?? 0)
    : balance
      ? balance.allowance + balance.adjustment - balance.used
      : 0;
  return (
    <article className="panel employee-leave-card">
      <header>
        <LeaveTypeIcon code={type.code} color={type.color} />
        <h3>{t(type.name)}</h3>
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
            title={t("Projected balance")}
          >
            <CalendarClock size={16} />
          </Button>
        )}
        {onAdjust && (
          <span className="employee-leave-card-menu">
            <RowMenu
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

function LeaveTypeIcon({ code, color }: { code: string; color: string }) {
  const Resolved = LEAVE_TYPE_ICONS[code] ?? CalendarDays;
  return (
    <span
      className="employee-leave-type-icon"
      style={{ backgroundColor: `${color}1f`, color }}
      aria-hidden="true"
    >
      <Resolved size={16} />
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
  const typeColor = useMemo(
    () => new Map(types.map((type) => [type.id, type.color])),
    [types],
  );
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
  function actionsFor(item: ProfileLeaveRequest): MenuAction[] {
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
    const withdraw: MenuAction = {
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
      grow: 1,
      minWidth: 210,
      sortValue: (item) => item.startDate,
      exportHeader: ["Absence type", "Start date", "End date"],
      exportValue: (item) => [t(item.typeName), item.startDate, item.endDate],
      cell: (item) => (
        <span className="employee-leave-request-type">
          <LeaveTypeIcon
            code={item.typeCode}
            color={typeColor.get(item.leaveTypeId) ?? "#62656b"}
          />
          <span>
            <strong>{t(item.typeName)}</strong>
            <small>
              {formatShortDate(item.startDate, locale)} –{" "}
              {formatShortDate(item.endDate, locale)}
            </small>
          </span>
        </span>
      ),
    },
    {
      key: "days",
      header: "Days",
      align: "end",
      minWidth: 90,
      exportValue: (item) => item.days,
      cell: (item) => `${formatDays(item.days)} ${t("d.")}`,
    },
    {
      key: "status",
      header: "Status",
      minWidth: 190,
      exportValue: (item) => t(STATUS_LABELS[item.status] ?? item.status),
      cell: (item) => (
        <span className="employee-leave-status">
          <Chip status={item.status}>
            {t(STATUS_LABELS[item.status] ?? item.status)}
          </Chip>
          {item.status !== "pending" && <ApprovalMark request={item} />}
        </span>
      ),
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
              <button
                type="button"
                className="employee-leave-review-button"
                onClick={() => act(item, "rejected")}
                aria-label={`${t("Reject leave request")}: ${t(item.typeName)}`}
                title={t("Reject leave request")}
                disabled={busyId !== null}
                aria-busy={busyId === item.id}
              >
                <X size={15} />
              </button>
              <button
                type="button"
                className="employee-leave-review-button"
                onClick={() => act(item, "approved")}
                aria-label={`${t("Approve leave request")}: ${t(item.typeName)}`}
                title={t("Approve leave request")}
                disabled={busyId !== null}
                aria-busy={busyId === item.id}
              >
                <Check size={15} />
              </button>
            </>
          )}
          <RowMenu actions={actionsFor(item)} />
        </span>
      ),
    },
  ];

  return (
    <section className="panel employee-leave-section">
      {error && (
        <p className="form-message error" role="alert">
          {error}
        </p>
      )}
      <DataTable
        rows={rows}
        sizeRows={requests}
        rowKey={(item) => item.id}
        columns={columns}
        ariaLabel={t("Requests")}
        density="compact"
        pageSize={REQUESTS_PAGE_SIZE}
        page={page}
        onPageChange={setPage}
        defaultSort={{ key: "type", direction: "desc" }}
        exportFileName="leave-requests"
        empty={{ icon: CalendarDays, text: t("No leave requests yet.") }}
        toolbar={({ exportMenu }) => (
          <header className="employee-leave-section-heading">
            <h2>{t("Requests")}</h2>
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
    request.status === "approved"
      ? [CircleCheck, `${t("Approved")}${by}`, "approved"]
      : request.status === "rejected"
        ? [CircleX, `${t("Rejected")}${by}`, "rejected"]
        : [CircleHelp, `${t("Withdrawn")}${by}`, "withdrawn"];
  return (
    <span
      className={`employee-leave-approval ${tone}`}
      title={label}
      aria-label={label}
      role="img"
    >
      <Icon size={15} />
    </span>
  );
}

/** Three-dot menu; positioned fixed so the table's scroll box cannot clip it. */
type MenuAction = DataTableRowAction & {
  /** Why the item is disabled; shown as its tooltip. */
  hint?: string;
};

function RowMenu({ actions }: { actions: MenuAction[] }) {
  const { t } = useI18n();
  const anchorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{
    top: number;
    right: number;
  } | null>(null);
  const [confirming, setConfirming] = useState<DataTableRowAction | null>(null);
  useDismissibleLayer(position !== null, anchorRef, () => setPosition(null));
  // The panel is fixed to where the button was: close it once the page or
  // the table scrolls or resizes, so it never floats over another row.
  useEffect(() => {
    if (!position) return;
    const close = () => setPosition(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [position]);
  // Keyboard users land on the first item when the menu opens.
  const isOpen = position !== null;
  useEffect(() => {
    if (!isOpen) return;
    panelRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus({ preventScroll: true });
  }, [isOpen]);

  function closeAndReturnFocus() {
    setPosition(null);
    triggerRef.current?.focus({ preventScroll: true });
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]',
      ) ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "ArrowDown"
        ? (current + 1) % items.length
        : event.key === "ArrowUp"
          ? (current - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : null;
    if (next !== null) {
      event.preventDefault();
      items[next].focus({ preventScroll: true });
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeAndReturnFocus();
    } else if (event.key === "Tab") {
      setPosition(null);
    }
  }

  if (actions.length === 0) return null;
  return (
    <div className="employee-leave-row-menu" ref={anchorRef}>
      <Button
        ref={triggerRef}
        type="button"
        variant="icon"
        aria-label={t("More actions")}
        title={t("More actions")}
        aria-haspopup="menu"
        aria-expanded={position !== null}
        onClick={(event) => {
          if (position) {
            setPosition(null);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setPosition({
            top: rect.bottom + 4,
            right: window.innerWidth - rect.right,
          });
        }}
      >
        <Ellipsis size={16} />
      </Button>
      {position && (
        <div
          ref={panelRef}
          className="dropdown-panel employee-leave-menu-panel"
          role="menu"
          aria-label={t("More actions")}
          onKeyDown={moveFocus}
          style={{
            position: "fixed",
            top: position.top,
            right: position.right,
          }}
        >
          {actions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                className={action.danger ? "danger" : undefined}
                // aria-disabled keeps the reason tooltip working on hover.
                aria-disabled={action.disabled || undefined}
                title={action.hint}
                aria-label={
                  action.hint ? `${action.label}. ${action.hint}` : undefined
                }
                onClick={() => {
                  if (action.disabled) return;
                  setPosition(null);
                  // Any action with a confirmation title asks first, red or not.
                  if (action.danger || action.confirmTitle)
                    setConfirming(action);
                  else action.onClick?.();
                }}
              >
                <Icon size={15} />
                {action.label}
              </button>
            );
          })}
        </div>
      )}
      {confirming && (
        <ConfirmActionDialog
          action={confirming}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            confirming.onClick?.();
          }}
        />
      )}
    </div>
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
  const tracksBalance =
    profile.types.find((type) => type.id === typeId)?.code !== "unpaid";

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
      cell: (row) => (row.used ? formatDays(row.used) : ""),
    },
    {
      key: "accrued",
      header: "Accrued",
      align: "end",
      minWidth: 100,
      exportValue: (row) => (row.accrued ? row.accrued : null),
      cell: (row) => (row.accrued ? `+${formatDays(row.accrued)}` : ""),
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
          : `${formatDays(row.balanceAfter)} ${t("d.")}`,
    },
  ];

  return (
    <section className="panel employee-leave-section">
      <DataTable
        rows={rows}
        rowKey={(row) => row.id}
        columns={columns}
        ariaLabel={t("History")}
        density="compact"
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
              <h2>{t("History")}</h2>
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
                  {formatDays(history?.totalUsed ?? 0)} <small>{t("d.")}</small>
                </dd>
              </div>
              {tracksBalance && (
                <div>
                  <dt>{t("Total adjustments")}</dt>
                  <dd>{formatSigned(history?.totalAdjustments ?? 0)}</dd>
                </div>
              )}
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
        <div className="dialog-header">
          <h2 id="leave-adjustment-title">
            {t(type.name)} {t("adjustment")}
          </h2>
          <Button
            type="button"
            variant="icon"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={19} />
          </Button>
        </div>
        <form className="form-grid" onSubmit={submit}>
          <label className="span-two">
            <span>
              {t("Amount")}
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            </span>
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
          </label>
          <div className="span-two">
            <DateField
              name="effectiveDateDisplay"
              label={t("Date")}
              value={date}
              required
              onValueChange={setDate}
            />
          </div>
          <label className="span-two">
            {t("Comment")}
            <textarea name="comment" rows={4} maxLength={500} />
          </label>
          <div className="span-two">
            <FileField
              name="file"
              onFilesChange={(files) =>
                setFileError(files[0] ? (checkAttachment(files[0]) ?? "") : "")
              }
              label={t("Attachment")}
              hint={t("PDF, DOCX, JPEG, PNG or WebP · maximum 10 MB.")}
            />
          </div>
          {fileError && (
            <p className="form-error span-two" role="alert">
              {t(fileError)}
            </p>
          )}
          {error && (
            <p className="form-error span-two" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions span-two">
            <Button
              type="submit"
              variant="primary"
              disabled={!valid || !date || busy || fileError !== ""}
            >
              {busy ? t("Saving…") : t("Save")}
            </Button>
          </div>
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

function LeaveForecastDrawer({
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
      className="dialog-backdrop employee-leave-drawer-layer"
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
        <div
          className="employee-leave-drawer-tabs"
          role="tablist"
          aria-label={t("Accrual period")}
        >
          {(["current", "next"] as const).map((key) => (
            <button
              key={key}
              id={`employee-leave-forecast-tab-${key}`}
              type="button"
              role="tab"
              aria-selected={periodKey === key}
              aria-controls="employee-leave-forecast-panel"
              className={periodKey === key ? "active" : ""}
              onClick={() => setPeriodKey(key)}
            >
              {key === "current"
                ? t("Current accrual period")
                : t("Next accrual period")}
            </button>
          ))}
        </div>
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
