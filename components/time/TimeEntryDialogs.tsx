"use client";

import { FormEvent, useRef, useState } from "react";
import { Building2, HousePlug, PencilLine, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { dateKeyInTimeZone, zonedDateTimeToUtc } from "@/modules/shared/date";
import type {
  BreakEntryDto,
  TimeCorrectionDto,
  TimeEntryDto,
  TimeProjectDto,
} from "@/modules/time/types";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { DateField } from "@/components/ui/DateField";
import {
  editedEntryTimes,
  formatMinutes,
  netDurationMinutes,
} from "@/modules/time/domain";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { ConfirmActionDialog } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";

export function ManualEntryDialog({
  today,
  projects,
  onClose,
  onCreated,
  timeZone = "Europe/Kyiv",
}: {
  today: string;
  projects: TimeProjectDto[];
  onClose: () => void;
  onCreated?: (entry: TimeEntryDto) => void;
  timeZone?: string;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const date = String(data.get("date"));
    const response = await fetch("/api/time/entries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clockIn: toUtcIso(date, String(data.get("clockIn")), timeZone),
        clockOut: toUtcIso(date, String(data.get("clockOut")), timeZone),
        note: data.get("note"),
        projectId: data.get("projectId") || null,
        timeCode: data.get("timeCode"),
        workMode: data.get("workMode"),
      }),
    });
    const result = (await response.json()) as {
      entry?: TimeEntryDto;
      error?: string;
    };
    if (!response.ok) {
      setError(result.error ?? "Could not add the time entry.");
      setBusy(false);
      return;
    }
    if (result.entry && onCreated) {
      onCreated(result.entry);
      onClose();
    } else window.location.reload();
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog" role="dialog" aria-modal="true">
        <DialogHeader
          eyebrow={t("Timesheet")}
          title={t("Add time manually")}
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <Field label={t("Work mode")} className="span-two">
              <select name="workMode" defaultValue="office">
                <option value="office">{t("In office")}</option>
                <option value="remote">{t("Remote")}</option>
              </select>
            </Field>
            <div className="span-two">
              <DateField name="date" label={t("Date")} value={today} required />
            </div>
            <Field label={t("Clock in")}>
              <input name="clockIn" type="time" defaultValue="09:00" required />
            </Field>
            <Field label={t("Clock out")}>
              <input
                name="clockOut"
                type="time"
                defaultValue="18:00"
                required
              />
            </Field>
            <Field label={t("Project")} className="span-two">
              <select name="projectId" defaultValue="">
                <option value="">{t("No project")}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Time code")} className="span-two">
              <select name="timeCode" defaultValue="project">
                <option value="project">{t("Project work")}</option>
                <option value="internal">{t("Internal work")}</option>
                <option value="learning">{t("Learning")}</option>
                <option value="admin">{t("Administration")}</option>
              </select>
            </Field>
            <Field label={t("Note")} className="span-two">
              <textarea name="note" rows={3} placeholder={t("Optional note")} />
            </Field>
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" disabled={busy}>
              {busy ? t("Adding…") : t("Add entry")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}

export function DayEntriesDialog({
  date,
  entries,
  breaks,
  summary,
  projects,
  projectNames,
  onClose,
  onUpdated,
  onDeleted,
  onAdd,
  timeZone = "Europe/Kyiv",
  readOnly = false,
}: {
  date: string;
  entries: TimeEntryDto[];
  breaks: BreakEntryDto[];
  /** The day's totals in minutes; omitted when its data is not loaded. */
  summary?: {
    worked: number;
    breaks: number;
    absence: number;
    expected: number;
  };
  projects: TimeProjectDto[];
  projectNames: Record<number, string>;
  onClose: () => void;
  onUpdated: (entry: TimeEntryDto) => void;
  onDeleted: (id: number) => void;
  onAdd: () => void;
  timeZone?: string;
  // Another employee's day: the time APIs act on the signed-in user only.
  readOnly?: boolean;
}) {
  const { locale, t } = useI18n();
  const [editing, setEditing] = useState<TimeEntryDto | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [deleting, setDeleting] = useState<TimeEntryDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sortedEntries = [...entries].sort((left, right) =>
    left.clockIn.localeCompare(right.clockIn),
  );

  function projectName(entry: TimeEntryDto) {
    if (!entry.projectId) return undefined;
    return (
      projects.find((project) => project.id === entry.projectId)?.name ??
      projectNames[entry.projectId] ??
      t("Current project")
    );
  }

  async function remove(entry: TimeEntryDto) {
    setDeleting(null);
    setBusy(true);
    setError("");
    let failure: string | undefined = "Could not delete time entry.";
    try {
      const response = await fetch(`/api/time/entries/${entry.id}`, {
        method: "DELETE",
      });
      if (response.ok) failure = undefined;
      else {
        const result = (await response.json()) as { error?: string };
        failure = result.error ?? failure;
      }
    } catch {
      // The generic error above.
    }
    if (failure) setError(t(failure));
    else onDeleted(entry.id);
    setBusy(false);
    // The trash button was disabled or is gone: keep focus in the panel.
    panelRef.current?.querySelector<HTMLElement>("h2")?.focus();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing?.clockOut) return;
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const clockIn = String(data.get("clockIn"));
    const clockOut = String(data.get("clockOut"));
    const response = await fetch("/api/time/entries", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: editing.id,
        ...editedEntryTimes(
          { clockIn: editing.clockIn, clockOut: editing.clockOut },
          clockIn,
          clockOut,
          timeZone,
        ),
        projectId: data.get("projectId") || null,
        timeCode: data.get("timeCode"),
        workMode: data.get("workMode"),
        note: data.get("note"),
      }),
    });
    const result = (await response.json()) as {
      entry?: TimeEntryDto;
      error?: string;
    };
    if (!response.ok || !result.entry) {
      setError(t(result.error ?? "Could not update time."));
    } else {
      onUpdated(result.entry);
      setEditing(null);
    }
    setBusy(false);
  }

  return (
    // Escape reaches both dialogs: while confirming it only cancels the delete.
    <DialogBackdrop
      className="dialog-backdrop bg-transparent! backdrop-filter-none!"
      onClose={() => !deleting && onClose()}
    >
      <div
        ref={panelRef}
        className="dialog fixed inset-y-0 right-0 w-[min(440px,100vw)]! max-h-none! rounded-none!"
        role="dialog"
        aria-modal="true"
      >
        <DialogHeader
          eyebrow={t("Work sessions")}
          title={
            <>
              {new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              }).format(new Date(`${date}T12:00:00`))}
            </>
          }
          onClose={onClose}
        />
        {editing ? (
          <form className="dialog-form" onSubmit={save}>
            <DialogBody className="form-grid">
              <Field label={t("Clock in")}>
                <input
                  name="clockIn"
                  type="time"
                  defaultValue={timeInZone(editing.clockIn, timeZone)}
                  required
                />
              </Field>
              <Field label={t("Clock out")}>
                <input
                  name="clockOut"
                  type="time"
                  defaultValue={
                    editing.clockOut
                      ? timeInZone(editing.clockOut, timeZone)
                      : "18:00"
                  }
                  required
                />
              </Field>
              <Field label={t("Work mode")}>
                <select name="workMode" defaultValue={editing.workMode}>
                  <option value="office">{t("In office")}</option>
                  <option value="remote">{t("Remote")}</option>
                </select>
              </Field>
              <Field label={t("Project")}>
                <select name="projectId" defaultValue={editing.projectId ?? ""}>
                  <option value="">{t("No project")}</option>
                  {/* The entry keeps a project its employee has since left. */}
                  {editing.projectId &&
                    !projects.some(
                      (project) => project.id === editing.projectId,
                    ) && (
                      <option value={editing.projectId}>
                        {projectName(editing)}
                      </option>
                    )}
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("Time code")} className="span-two">
                <select name="timeCode" defaultValue={editing.timeCode}>
                  <option value="project">{t("Project work")}</option>
                  <option value="internal">{t("Internal work")}</option>
                  <option value="learning">{t("Learning")}</option>
                  <option value="admin">{t("Administration")}</option>
                </select>
              </Field>
              <Field label={t("Note")} className="span-two">
                <textarea
                  name="note"
                  defaultValue={editing.note ?? ""}
                  rows={3}
                />
              </Field>
              {error && <FormError className="span-two">{error}</FormError>}
            </DialogBody>
            <DialogActions>
              <Button
                variant="ghost"
                type="button"
                onClick={() => {
                  setError("");
                  setEditing(null);
                }}
              >
                {t("Cancel")}
              </Button>
              <Button variant="primary" disabled={busy}>
                {busy ? t("Saving…") : t("Save")}
              </Button>
            </DialogActions>
          </form>
        ) : (
          <DialogBody>
            {summary && (
              <dl className="mb-4 flex flex-wrap justify-between gap-2">
                {(
                  [
                    ["Worked", summary.worked],
                    ["Breaks", summary.breaks],
                    ["Absence", summary.absence],
                    ["Expected", summary.expected],
                  ] as const
                ).map(([label, minutes]) => (
                  <div key={label}>
                    <dt className="text-[length:var(--text-xs)] text-muted">
                      {t(label)}
                    </dt>
                    <dd className="mt-1 font-bold">
                      {minutes ? formatMinutes(minutes, t) : "–"}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {error && <FormError>{error}</FormError>}
            <div className="mb-4 grid">
              {sortedEntries.map((entry, index) => (
                <article
                  key={entry.id}
                  className="grid gap-2 border-t border-neutral-bg py-3"
                >
                  <header className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-2">
                    <span className="grid size-[34px] place-items-center rounded-md bg-incora-yellow-light text-incora-yellow-dark">
                      {entry.workMode === "remote" ? (
                        <HousePlug size={16} />
                      ) : (
                        <Building2 size={16} />
                      )}
                    </span>
                    <span>
                      <strong className="block wrap-anywhere">
                        {projectName(entry) ?? t("No project")}
                      </strong>
                      <small className="mt-1 block wrap-anywhere text-muted">
                        {t("Entry #")}
                        {index + 1} ·{" "}
                        {entry.workMode === "remote"
                          ? t("Remote")
                          : t("In office")}
                      </small>
                    </span>
                    {entry.clockOut && !readOnly && (
                      <span className="flex gap-1">
                        <Button
                          variant="icon"
                          disabled={busy}
                          onClick={() => {
                            setError("");
                            setEditing(entry);
                          }}
                          aria-label={t("Edit")}
                        >
                          <PencilLine size={15} />
                        </Button>
                        <Button
                          variant="icon"
                          disabled={busy}
                          onClick={() => setDeleting(entry)}
                          aria-label={t("Delete")}
                        >
                          <Trash2 size={15} />
                        </Button>
                      </span>
                    )}
                  </header>
                  <div className="grid gap-1 rounded-lg border border-neutral-bg px-3 py-2">
                    <span>
                      {t("Clock in")}{" "}
                      <strong>
                        {formatEntryTime(entry.clockIn, date, timeZone)}
                      </strong>
                    </span>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span>
                        {t("Clock out")}{" "}
                        <strong>
                          {entry.clockOut
                            ? formatEntryTime(entry.clockOut, date, timeZone)
                            : "–"}
                        </strong>
                      </span>
                      <Chip tone={entry.clockOut ? "success" : "warning"}>
                        {entry.clockOut
                          ? formatMinutes(netDurationMinutes(entry, breaks), t)
                          : t("In progress")}
                      </Chip>
                    </div>
                  </div>
                  {entry.note && (
                    <p className="wrap-anywhere text-muted">{entry.note}</p>
                  )}
                </article>
              ))}
              {entries.length === 0 && (
                <EmptyState>{t("No work sessions for this day.")}</EmptyState>
              )}
            </div>
            {!readOnly && (
              <Button variant="primary" block onClick={onAdd}>
                <Plus size={15} /> {t("Add time")}
              </Button>
            )}
          </DialogBody>
        )}
      </div>
      {deleting && (
        <ConfirmActionDialog
          action={{
            icon: Trash2,
            label: t("Delete"),
            danger: true,
            confirmTitle: `${t("Delete time entry")}?`,
          }}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove(deleting)}
        />
      )}
    </DialogBackdrop>
  );
}

function toUtcIso(date: string, time: string, timeZone: string) {
  const value = zonedDateTimeToUtc(date, time, timeZone);
  if (!value) throw new Error("Invalid date or time");
  return value.toISOString();
}

function timeInZone(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(new Date(value));
}

/** HH:MM, with the date in front when it is not the open day. */
function formatEntryTime(value: string, openDay: string, timeZone: string) {
  const day = dateKeyInTimeZone(value, timeZone) ?? openDay;
  const time = timeInZone(value, timeZone);
  return day === openDay ? time : `${day} ${time}`;
}

export function CorrectionDialog({
  entry,
  onClose,
  onCreated,
}: {
  entry: TimeEntryDto;
  onClose: () => void;
  onCreated: (item: TimeCorrectionDto) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const date = entry.clockIn.slice(0, 10);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/time/corrections", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        timeEntryId: entry.id,
        requestedClockIn: `${date}T${data.get("clockIn")}:00`,
        requestedClockOut: `${date}T${data.get("clockOut")}:00`,
        reason: data.get("reason"),
      }),
    });
    const result = (await response.json()) as {
      correction?: TimeCorrectionDto;
      error?: string;
    };
    if (!response.ok || !result.correction) {
      setError(result.error ?? "Could not create the request.");
      setBusy(false);
      return;
    }
    onCreated(result.correction);
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog" role="dialog" aria-modal="true">
        <DialogHeader
          eyebrow={t("Timesheet")}
          title={t("Request a correction")}
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <Field label={t("Clock in")}>
              <input
                name="clockIn"
                type="time"
                defaultValue={entry.clockIn.slice(11, 16)}
                required
              />
            </Field>
            <Field label={t("Clock out")}>
              <input
                name="clockOut"
                type="time"
                defaultValue={entry.clockOut?.slice(11, 16) ?? "18:00"}
                required
              />
            </Field>
            <Field label={t("Reason")} className="span-two">
              <textarea
                name="reason"
                rows={4}
                placeholder={t("Explain what needs to be corrected…")}
                required
              />
            </Field>
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" disabled={busy}>
              {busy ? t("Sending…") : t("Send request")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}
