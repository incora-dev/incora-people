"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DialogBackdrop } from "@/components/ui/DialogBackdrop";
import { DateField } from "@/components/ui/DateField";
import { formatCount } from "@/lib/i18n";

export type LeaveRequestBalance = {
  id: number;
  leaveTypeId: number;
  name: string;
  allowance: number;
  used: number;
  adjustment: number;
};

export type LeaveRequestHoliday = { date: string; name: string };

export function LeaveRequestDialog({
  balances,
  holidays,
  workDays,
  onClose,
  readOnlyPreview = false,
  loading = false,
  loadError = "",
  defaultLeaveTypeId,
  onSubmitted,
  employeeId,
  employeeName,
}: {
  balances: LeaveRequestBalance[];
  holidays: LeaveRequestHoliday[];
  workDays: string;
  onClose: () => void;
  readOnlyPreview?: boolean;
  /** Form options are still being fetched (global header entry point). */
  loading?: boolean;
  loadError?: string;
  /** Leave type selected when the form opens. */
  defaultLeaveTypeId?: number;
  /** Runs after a successful submit; reloads the page when omitted. */
  onSubmitted?: () => void;
  /** Files the request for this employee instead of the signed-in one. */
  employeeId?: number;
  employeeName?: string;
}) {
  const { locale, t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [dailyAmounts, setDailyAmounts] = useState<Record<string, 0 | 0.5 | 1>>(
    {},
  );
  const holidayDates = useMemo(
    () => new Set(holidays.map((item) => item.date)),
    [holidays],
  );
  const selectedDays = useMemo(
    () => buildLeaveDays(startDate, endDate, holidayDates, workDays),
    [endDate, holidayDates, startDate, workDays],
  );
  const selectedTotal = selectedDays.reduce(
    (total, day) => total + (dailyAmounts[day.date] ?? (day.working ? 1 : 0)),
    0,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnlyPreview) return;
    setBusy(true);
    setError("");
    const payload = Object.fromEntries(
      new FormData(event.currentTarget).entries(),
    );
    Object.assign(payload, {
      ...(employeeId ? { employeeId } : {}),
      duration: "full",
      dailyAllocations: selectedDays.map((day) => ({
        date: day.date,
        amount: dailyAmounts[day.date] ?? (day.working ? 1 : 0),
      })),
    });
    try {
      const response = await fetch("/api/leave/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setError(t(result.error ?? "Could not submit the request."));
        setBusy(false);
        return;
      }
    } catch {
      setError(t("Could not submit the request."));
      setBusy(false);
      return;
    }
    if (onSubmitted) {
      onSubmitted();
      return;
    }
    window.location.reload();
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog compact-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-request-title"
      >
        <div className="dialog-header">
          <div>
            <p className="eyebrow">{t("Leave")}</p>
            <h2 id="leave-request-title">{t("Request leave")}</h2>
            {employeeName && (
              <p className="muted">
                {t("For employee")}: {employeeName}
              </p>
            )}
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={19} />
          </button>
        </div>
        {loading || loadError ? (
          <div className="form-grid">
            <p
              className={loadError ? "form-error span-two" : "span-two"}
              role={loadError ? "alert" : "status"}
            >
              {loadError || t("Loading…")}
            </p>
            <div className="dialog-actions span-two">
              <button
                type="button"
                className="button ghost-button"
                onClick={onClose}
              >
                {t("Close")}
              </button>
            </div>
          </div>
        ) : (
          <form className="form-grid" onSubmit={submit}>
            <label className="span-two">
              {t("Leave type")}
              <select
                name="leaveTypeId"
                required
                defaultValue={
                  balances.some(
                    (balance) => balance.leaveTypeId === defaultLeaveTypeId,
                  )
                    ? defaultLeaveTypeId
                    : balances[0]?.leaveTypeId
                }
              >
                {balances.map((balance) => {
                  const available =
                    balance.allowance + balance.adjustment - balance.used;
                  return (
                    <option value={balance.leaveTypeId} key={balance.id}>
                      {t(balance.name)} · {available} {t("days available")}
                    </option>
                  );
                })}
              </select>
            </label>
            {balances.length === 0 && (
              <p className="form-error span-two" role="alert">
                {t("No leave types are available for you this year.")}
              </p>
            )}
            <DateField
              name="startDate"
              label={t("From")}
              value={startDate}
              required
              onValueChange={(value) => {
                setStartDate(value);
                if (!endDate || endDate < value) setEndDate(value);
              }}
            />
            <DateField
              key={endDate}
              name="endDate"
              label={t("To")}
              value={endDate}
              min={startDate || undefined}
              required
              onValueChange={setEndDate}
            />
            {selectedDays.length > 0 && (
              <fieldset className="span-two leave-day-editor">
                <legend>{t("Days in this request")}</legend>
                <p>{t("Choose a full day, half day or skip each date.")}</p>
                <div className="leave-day-editor-list">
                  {selectedDays.map((day) => (
                    <label key={day.date}>
                      <span>
                        <strong>{formatLeaveDay(day.date)}</strong>
                        {!day.working && (
                          <small>
                            {day.holidayName || t("Non-working day")}
                          </small>
                        )}
                      </span>
                      <select
                        value={dailyAmounts[day.date] ?? (day.working ? 1 : 0)}
                        disabled={!day.working}
                        onChange={(event) =>
                          setDailyAmounts((current) => ({
                            ...current,
                            [day.date]: Number(event.target.value) as
                              0 | 0.5 | 1,
                          }))
                        }
                      >
                        <option value={0}>{t("Skip")}</option>
                        <option value={0.5}>{t("Half day")}</option>
                        <option value={1}>{t("Full day")}</option>
                      </select>
                    </label>
                  ))}
                </div>
                <strong className="leave-day-total">
                  {t("Total")}:{" "}
                  {formatCount(
                    locale,
                    selectedTotal,
                    { one: "день", few: "дні", many: "днів" },
                    { one: "day", many: "days" },
                  )}
                </strong>
              </fieldset>
            )}
            <label className="span-two">
              {t("Comment")}
              <textarea
                name="reason"
                rows={3}
                placeholder={t("Optional context for your manager")}
              />
            </label>
            {error && <p className="form-error span-two">{error}</p>}
            <div className="dialog-actions span-two">
              <button
                type="button"
                className="button ghost-button"
                onClick={onClose}
              >
                {t("Cancel")}
              </button>
              <button
                className="button primary-button"
                disabled={busy || balances.length === 0 || selectedTotal <= 0}
              >
                {busy ? t("Submitting…") : t("Submit request")}
              </button>
            </div>
          </form>
        )}
      </div>
    </DialogBackdrop>
  );
}

function buildLeaveDays(
  start: string,
  end: string,
  holidays: ReadonlySet<string>,
  workDays = "1,2,3,4,5",
) {
  if (!start || !end || end < start) return [];
  const result: {
    date: string;
    working: boolean;
    holidayName?: string;
  }[] = [];
  const cursor = new Date(`${start}T12:00:00Z`);
  const last = new Date(`${end}T12:00:00Z`);
  if (Number.isNaN(cursor.getTime()) || Number.isNaN(last.getTime())) return [];
  const scheduledDays = new Set(workDays.split(",").map(Number));
  while (cursor <= last && result.length < 366) {
    const date = cursor.toISOString().slice(0, 10);
    const weekday = cursor.getUTCDay();
    result.push({
      date,
      working:
        scheduledDays.has(weekday === 0 ? 7 : weekday) && !holidays.has(date),
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

function formatLeaveDay(date: string) {
  return new Intl.DateTimeFormat("uk-UA", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T12:00:00Z`));
}

type LeaveRequestOptions = {
  balances: LeaveRequestBalance[];
  holidays: LeaveRequestHoliday[];
  workDays: string;
};

/**
 * "Request leave" from anywhere in the app (header quick menu): loads the
 * form options on demand and opens the dialog without leaving the page.
 */
export function GlobalLeaveRequestDialog({
  onClose,
  defaultLeaveTypeId,
  onSubmitted,
  employeeId,
  employeeName,
}: {
  onClose: () => void;
  defaultLeaveTypeId?: number;
  onSubmitted?: () => void;
  employeeId?: number;
  employeeName?: string;
}) {
  const { t } = useI18n();
  const [options, setOptions] = useState<LeaveRequestOptions | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const url = employeeId
      ? `/api/leave/request-options?employeeId=${employeeId}`
      : "/api/leave/request-options";
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as
          LeaveRequestOptions | { error?: string };
        if (!response.ok || !("balances" in result)) {
          setLoadError(
            t(
              ("error" in result && result.error) ||
                "Could not load leave options.",
            ),
          );
          return;
        }
        setOptions(result);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLoadError(t("Could not load leave options."));
      });
    return () => controller.abort();
  }, [employeeId, t]);

  return (
    <LeaveRequestDialog
      balances={options?.balances ?? []}
      holidays={options?.holidays ?? []}
      workDays={options?.workDays ?? "1,2,3,4,5"}
      onClose={onClose}
      loading={!options && !loadError}
      loadError={loadError}
      defaultLeaveTypeId={defaultLeaveTypeId}
      onSubmitted={onSubmitted}
      employeeId={employeeId}
      employeeName={employeeName}
    />
  );
}
