"use client";

import { useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  BriefcaseMedical,
  CalendarDays,
  ChevronLeft,
  Clock3,
  ChevronRight,
  Download,
  Handshake,
  List,
  Timer,
  Info,
  Plane,
  Plus,
  Star,
  WandSparkles,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { AutofillDialog } from "@/components/time/AutofillDialog";
import {
  DayEntriesDialog,
  ManualEntryDialog,
} from "@/components/time/TimeEntryDialogs";
import {
  dateKeyInTimeZone,
  formatTimeInZone,
  getDayDateRange,
  getMonthDateRange,
  isoWeekday,
  type DateContext,
} from "@/modules/shared/date";
import type {
  BreakEntryDto as BreakEntry,
  TimeEntryDto as TimeEntry,
  TimeProjectDto as TimeProject,
  WorkScheduleDto as WorkSchedule,
} from "@/modules/time/types";
import {
  clippedDurationMinutes,
  formatMinutes,
  intervalIntersectsRange,
  netDurationMinutes,
  netDurationMinutesClipped,
} from "@/modules/time/domain";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Tooltip } from "@/components/ui/Tooltip";

type DaySummary = {
  worked: number;
  breaks: number;
  absence: number;
  expected: number;
};

export function TimeTracker({
  openEntry,
  initialHistory,
  initialBreaks,
  absenceDays,
  absenceAllocations,
  leaveCodes = {},
  initialSchedule: schedule,
  initialDate: date,
  initialTimeZone,
  periodLocked,
  holidayDates,
  projects,
  projectNames,
  readOnly = false,
  pageHeader,
}: {
  openEntry: TimeEntry | undefined;
  initialHistory: TimeEntry[];
  initialBreaks: BreakEntry[];
  absenceDays: number;
  absenceAllocations: Record<string, number>;
  /** Leave type code per day; empty for viewers without leave access. */
  leaveCodes?: Record<string, string>;
  initialSchedule: WorkSchedule | undefined;
  /** The month shown; `today` stays the real date. */
  initialDate: DateContext;
  initialTimeZone: string;
  periodLocked: boolean;
  holidayDates: string[];
  projects: TimeProject[];
  /** Names by id for projects in the history, also ones no longer offered. */
  projectNames: Record<number, string>;
  // Another employee's timesheet: the time APIs act on the signed-in user only.
  readOnly?: boolean;
  /** Page title and its buttons; the edit buttons then join them. */
  pageHeader?: { title: string; actions?: ReactNode };
}) {
  const { locale, t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [history, setHistory] = useState(initialHistory);
  const [breakHistory, setBreakHistory] = useState(initialBreaks);
  // A router refresh (header clock, autofill) brings new entries: take them.
  const [loaded, setLoaded] = useState({ initialHistory, initialBreaks });
  if (
    loaded.initialHistory !== initialHistory ||
    loaded.initialBreaks !== initialBreaks
  ) {
    setLoaded({ initialHistory, initialBreaks });
    setHistory(initialHistory);
    setBreakHistory(initialBreaks);
  }
  // "all", "none" (no project) or a project id.
  const [projectFilter, setProjectFilter] = useState("all");
  const shownHistory = useMemo(
    () =>
      projectFilter === "all"
        ? history
        : history.filter((entry) =>
            projectFilter === "none"
              ? !entry.projectId
              : entry.projectId === Number(projectFilter),
          ),
    [history, projectFilter],
  );
  // Breaks of the shown entries only, so the filter applies to them too.
  const shownBreaks = useMemo(() => {
    if (shownHistory === history) return breakHistory;
    const ids = new Set(shownHistory.map((entry) => entry.id));
    return breakHistory.filter((item) => ids.has(item.timeEntryId));
  }, [breakHistory, history, shownHistory]);
  const projectOptions = new Map<number, string>([
    ...projects.map((project) => [project.id, project.name] as const),
    ...Object.entries(projectNames).map(
      ([id, name]) => [Number(id), name] as const,
    ),
  ]);
  const timeZone = schedule?.timezone ?? initialTimeZone;
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDate, setManualDate] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [autofillOpen, setAutofillOpen] = useState(false);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const monthDays = new Date(Date.UTC(date.year, date.month, 0)).getUTCDate();
  const monthRange = getMonthDateRange(date.monthKey, timeZone);
  const currentMonth = date.today.startsWith(date.monthKey);

  const monthStats = useMemo(() => {
    const monthEntries = shownHistory.filter((entry) => {
      if (!monthRange)
        return dateKeyInZone(entry.clockIn, timeZone).startsWith(date.monthKey);
      const start = new Date(entry.clockIn).getTime();
      const end = entry.clockOut
        ? new Date(entry.clockOut).getTime()
        : Number.POSITIVE_INFINITY;
      return (
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        start < new Date(monthRange.utcEnd).getTime() &&
        end > new Date(monthRange.utcStart).getTime()
      );
    });
    const worked = monthEntries.reduce((total, entry) => {
      if (!entry.clockOut) return total;
      return (
        total +
        (monthRange
          ? netDurationMinutesClipped(entry, breakHistory, monthRange)
          : netDurationMinutes(entry, breakHistory))
      );
    }, 0);
    const breaks = shownBreaks.reduce((total, entry) => {
      if (!entry.endedAt) return total;
      return (
        total +
        (monthRange
          ? clippedDurationMinutes(entry.startedAt, entry.endedAt, monthRange)
          : Math.max(
              0,
              Math.round(
                (new Date(entry.endedAt).getTime() -
                  new Date(entry.startedAt).getTime()) /
                  60000,
              ),
            ))
      );
    }, 0);
    const start = schedule?.startTime ?? "09:00";
    const end = schedule?.endTime ?? "18:00";
    const [startHour, startMinute] = start.split(":").map(Number);
    const [endHour, endMinute] = end.split(":").map(Number);
    const daily = Math.max(
      0,
      endHour * 60 +
        endMinute -
        startHour * 60 -
        startMinute -
        (schedule?.breakMinutes ?? 60),
    );
    const workDays = new Set(
      (schedule?.workDays ?? "1,2,3,4,5").split(",").map(Number),
    );
    const holidaySet = new Set(holidayDates);
    const scheduledDays = Array.from(
      { length: monthDays },
      (_, index) => new Date(date.year, date.month - 1, index + 1),
    ).filter(
      (day) =>
        workDays.has(isoWeekday(day.getDay())) &&
        !holidaySet.has(
          `${date.monthKey}-${String(day.getDate()).padStart(2, "0")}`,
        ),
    ).length;
    const expected = scheduledDays * daily;
    const credited = worked + absenceDays * daily;
    return {
      worked,
      breaks,
      expected,
      overtime: Math.max(0, worked - expected),
      absence: absenceDays * daily,
      difference: credited - expected,
      daily,
    };
  }, [
    absenceDays,
    date.month,
    date.monthKey,
    date.year,
    holidayDates,
    breakHistory,
    monthDays,
    monthRange,
    schedule,
    shownBreaks,
    shownHistory,
    timeZone,
  ]);

  function daySummary(day: string): DaySummary {
    const range = getDayDateRange(day, timeZone);
    const scheduled = (schedule?.workDays ?? "1,2,3,4,5")
      .split(",")
      .map(Number)
      .includes(isoWeekday(new Date(`${day}T12:00:00Z`).getUTCDay()));
    return {
      worked: range
        ? shownHistory.reduce(
            (total, entry) =>
              total + netDurationMinutesClipped(entry, breakHistory, range),
            0,
          )
        : 0,
      breaks: range
        ? shownBreaks.reduce(
            (total, item) =>
              total +
              clippedDurationMinutes(item.startedAt, item.endedAt, range),
            0,
          )
        : 0,
      absence: Math.round(
        Math.min(1, absenceAllocations[day] ?? 0) * monthStats.daily,
      ),
      expected: scheduled && !holidayDates.includes(day) ? monthStats.daily : 0,
    };
  }

  const signed = (minutes: number) =>
    `${minutes < 0 ? "−" : "+"}${formatHours(Math.abs(minutes), t)}`;
  const weekdayNames =
    locale === "uk"
      ? t("Day abbreviations").split(",")
      : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const dayRows = Array.from({ length: monthDays }, (_, index) => {
    const dateKey = `${date.monthKey}-${String(index + 1).padStart(2, "0")}`;
    const weekday = isoWeekday(new Date(`${dateKey}T12:00:00Z`).getUTCDay());
    return {
      dateKey,
      day: index + 1,
      weekday,
      entries: shownHistory
        .filter((entry) => entryOverlapsLocalDay(entry, dateKey, timeZone))
        .sort((x, y) => x.clockIn.localeCompare(y.clockIn)),
      ...daySummary(dateKey),
    };
  });
  type DayRow = (typeof dayRows)[number];
  const dayColumns: DataTableColumn<DayRow>[] = [
    {
      key: "day",
      header: "Day / Date",
      cell: (row) => `${row.day} ${weekdayNames[row.weekday - 1]}`,
    },
    {
      key: "expected",
      header: "Expected",
      cell: (row) => formatHours(row.expected, t),
    },
    {
      key: "worked",
      header: "Worked",
      cell: (row) => formatHours(row.worked, t),
    },
    {
      key: "interval",
      header: "Start / end",
      minWidth: 150,
      cell: (row) =>
        row.entries.length ? (
          <div className="grid gap-1 py-2 tabular-nums">
            {row.entries.map((entry) => (
              <div className="flex items-center gap-2" key={entry.id}>
                <Timer size={14} className="shrink-0 text-muted" aria-hidden />
                {formatTimeInZone(entry.clockIn, timeZone)} –{" "}
                {entry.clockOut
                  ? formatTimeInZone(entry.clockOut, timeZone)
                  : t("In progress")}
              </div>
            ))}
          </div>
        ) : (
          "—"
        ),
    },
    {
      key: "overtime",
      header: "Overtime",
      cell: (row) =>
        row.worked > row.expected
          ? formatHours(row.worked - row.expected, t)
          : "—",
    },
    {
      key: "breaks",
      header: "Breaks",
      cell: (row) => formatHours(row.breaks, t),
    },
    {
      key: "absence",
      header: "Absence",
      cell: (row) => formatHours(row.absence, t),
    },
    {
      key: "total",
      header: "Total worked",
      cell: (row) => formatHours(row.worked + row.absence, t),
    },
    {
      key: "difference",
      header: "Difference",
      cell: (row) => {
        const difference = row.worked + row.absence - row.expected;
        return (
          <span
            className={difference < 0 ? "text-error-text" : "text-success-text"}
          >
            {signed(difference)}
          </span>
        );
      },
    },
  ];
  const metrics = [
    {
      label: t("Expected"),
      hint: t(
        "Scheduled hours this month, without weekends and public holidays.",
      ),
      value: formatHours(monthStats.expected, t),
    },
    {
      label: t("Worked"),
      hint: t("Recorded time this month, without breaks."),
      value: formatHours(monthStats.worked, t),
    },
    {
      label: t("Overtime"),
      hint: t("Time worked above the expected hours of the month."),
      value: formatHours(monthStats.overtime, t),
    },
    {
      label: t("Breaks"),
      hint: t("All breaks taken this month."),
      value: formatHours(monthStats.breaks, t),
    },
    {
      label: t("Absence"),
      hint: t("Approved absences, counted in scheduled hours."),
      value: formatHours(monthStats.absence, t),
    },
    {
      label: t("Difference"),
      hint: t("Worked time plus absences minus expected hours."),
      value: signed(monthStats.difference),
      tone: monthStats.difference < 0 ? "text-error-text" : "text-success-text",
    },
  ];

  const editActions = !readOnly && (
    <>
      <LinkButton
        native
        variant="ghost"
        href={`/api/time/export?month=${date.monthKey}`}
      >
        <Download size={15} /> {t("Export")}
      </LinkButton>
      {!openEntry && !periodLocked && (
        <Button variant="ghost" onClick={() => setAutofillOpen(true)}>
          <WandSparkles size={15} /> {t("Autofill")}
        </Button>
      )}
      <Button
        variant="primary"
        id="manual"
        onClick={() => {
          setManualDate(currentMonth ? date.today : date.monthStart);
          setManualOpen(true);
        }}
        disabled={periodLocked}
      >
        <Plus size={15} /> {t("Add time")}
      </Button>
    </>
  );

  return (
    <>
      {pageHeader && (
        <PageHeader
          icon={Clock3}
          title={pageHeader.title}
          actions={
            <div className="page-actions">
              {pageHeader.actions}
              {editActions}
            </div>
          }
        />
      )}
      <section className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton
            variant="secondary"
            // With ?month, so the profile reopens its Time tab.
            href={`${pathname}?month=${date.today.slice(0, 7)}`}
            scroll={false}
            aria-current={currentMonth ? "date" : undefined}
          >
            {t("Current month")}
          </LinkButton>
          <LinkButton
            variant="icon"
            href={`${pathname}?month=${shiftMonth(date, -1)}`}
            scroll={false}
            aria-label={t("Previous month")}
          >
            <ChevronLeft size={16} />
          </LinkButton>
          <span className="text-muted">{formatMonth(date, locale)}</span>
          <LinkButton
            variant="icon"
            href={`${pathname}?month=${shiftMonth(date, 1)}`}
            scroll={false}
            aria-label={t("Next month")}
          >
            <ChevronRight size={16} />
          </LinkButton>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {!pageHeader && editActions}
            <select
              className="h-[34px]!"
              aria-label={t("Project")}
              value={projectFilter}
              onChange={(event) => setProjectFilter(event.target.value)}
            >
              <option value="all">{t("All projects")}</option>
              {[...projectOptions].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
              <option value="none">{t("No project")}</option>
            </select>
            <SegmentedControl
              // Options as tall as the project select; `!` beats the unlayered component CSS.
              className="[&_.segmented-option]:min-h-[34px]!"
              ariaLabel={t("Timesheet view")}
              value={view}
              onChange={setView}
              options={[
                {
                  value: "calendar",
                  icon: <CalendarDays size={14} />,
                  label: t("Calendar"),
                },
                {
                  value: "list",
                  icon: <List size={14} />,
                  label: t("List"),
                },
              ]}
            />
          </div>
        </div>
        {periodLocked && (
          <div className="time-warning">
            <AlertTriangle size={16} />{" "}
            {t(
              "This month is locked. Time entries and correction requests are read-only.",
            )}
          </div>
        )}
        {!readOnly &&
          openEntry &&
          dateKeyInZone(openEntry.clockIn, timeZone) !== date.today && (
            <div className="time-warning">
              <AlertTriangle size={16} />{" "}
              {t("This entry may be missing a clock-out.")}
              <button
                className="text-link"
                onClick={() =>
                  setSelectedDate(dateKeyInZone(openEntry.clockIn, timeZone))
                }
              >
                {t("Open day")}
              </button>
            </div>
          )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {metrics.map((metric, index) => (
            <div className="panel grid gap-2 p-4" key={metric.label}>
              <div className="flex items-center gap-1 text-(length:--text-sm)">
                {metric.label}
                <Tooltip
                  text={metric.hint}
                  // The last card sits at the right edge of the page.
                  align={index === metrics.length - 1 ? "end" : "start"}
                >
                  <span
                    className="inline-flex cursor-help"
                    tabIndex={0}
                    role="img"
                    aria-label={metric.hint}
                  >
                    <Info size={14} className="text-muted" aria-hidden />
                  </span>
                </Tooltip>
              </div>
              <strong
                className={`text-(length:--text-lg) ${metric.tone ?? ""}`}
              >
                {metric.value}
              </strong>
            </div>
          ))}
        </div>
        {view === "calendar" ? (
          <MonthCalendar
            date={date}
            holidayDates={holidayDates}
            absenceAllocations={absenceAllocations}
            leaveCodes={leaveCodes}
            summary={daySummary}
            signed={signed}
            onSelectDate={setSelectedDate}
          />
        ) : (
          <DataTable
            rows={dayRows}
            density="compact"
            rowKey={(row) => row.dateKey}
            columns={dayColumns}
            ariaLabel={t("Time entries")}
            defaultSort={null}
            pageSize={false}
            rowClassName={(row) =>
              row.weekday > 5 ? "bg-[#fafafa]" : undefined
            }
            onRowClick={(row) => setSelectedDate(row.dateKey)}
          />
        )}
        {autofillOpen && (
          <AutofillDialog
            month={date.monthKey}
            onClose={() => setAutofillOpen(false)}
            // The page holds the month's entries; a refresh brings the new ones.
            onDone={() => router.refresh()}
          />
        )}
        {selectedDate && (
          <DayEntriesDialog
            date={selectedDate}
            entries={shownHistory.filter((entry) =>
              entryOverlapsLocalDay(entry, selectedDate, timeZone),
            )}
            breaks={breakHistory}
            // Leave, holidays and entries are loaded for the current month only.
            summary={
              selectedDate.startsWith(date.monthKey)
                ? daySummary(selectedDate)
                : undefined
            }
            projects={projects}
            projectNames={projectNames}
            timeZone={timeZone}
            onClose={() => setSelectedDate(null)}
            onDeleted={(id) => {
              setHistory((items) => items.filter((item) => item.id !== id));
              setBreakHistory((items) =>
                items.filter((item) => item.timeEntryId !== id),
              );
            }}
            onUpdated={(updated) =>
              setHistory((items) =>
                items.map((item) => (item.id === updated.id ? updated : item)),
              )
            }
            readOnly={readOnly}
            onAdd={() => {
              setManualDate(selectedDate);
              setSelectedDate(null);
              setManualOpen(true);
            }}
          />
        )}
        {manualOpen && (
          <ManualEntryDialog
            today={manualDate ?? date.today}
            projects={projects}
            timeZone={timeZone}
            onClose={() => setManualOpen(false)}
            onCreated={(created) => setHistory((items) => [created, ...items])}
          />
        )}
      </section>
    </>
  );
}

function MonthCalendar({
  date,
  holidayDates,
  absenceAllocations,
  leaveCodes = {},
  summary,
  signed,
  onSelectDate,
}: {
  date: DateContext;
  holidayDates: string[];
  absenceAllocations: Record<string, number>;
  /** Leave type code per day; empty for viewers without leave access. */
  leaveCodes?: Record<string, string>;
  summary: (day: string) => DaySummary;
  signed: (minutes: number) => string;
  onSelectDate: (date: string) => void;
}) {
  const { locale, t } = useI18n();
  const monthDays = new Date(Date.UTC(date.year, date.month, 0)).getUTCDate();
  const blanks =
    (new Date(Date.UTC(date.year, date.month - 1, 1)).getUTCDay() || 7) - 1;
  const dayLabel = new Intl.DateTimeFormat(
    locale === "uk" ? "uk-UA" : "en-GB",
    {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    },
  );
  const cell =
    "min-h-[104px] border-t border-r border-neutral-bg p-2 [&:nth-child(7n)]:border-r-0";
  return (
    <div className="panel overflow-x-auto p-0">
      <div className="grid min-w-[700px] grid-cols-7">
        {(locale === "uk"
          ? t("Day abbreviations").split(",")
          : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        ).map((day) => (
          <div
            className="border-r border-neutral-bg bg-[#fafafa] px-2 py-3 text-(length:--text-xs) text-muted last:border-r-0"
            key={day}
          >
            {day}
          </div>
        ))}
        {Array.from({ length: blanks }, (_, index) => (
          <div className={`${cell} bg-[#fafafa]`} key={`blank-${index}`} />
        ))}
        {Array.from({ length: monthDays }, (_, index) => {
          const day = index + 1;
          const dateKey = `${date.monthKey}-${String(day).padStart(2, "0")}`;
          const { worked, absence, expected } = summary(dateKey);
          const holiday = holidayDates.includes(dateKey);
          const onLeave = (absenceAllocations[dateKey] ?? 0) > 0;
          const weekday = isoWeekday(
            new Date(Date.UTC(date.year, date.month - 1, day)).getUTCDay(),
          );
          // Past workdays and today that still owe time show their shortfall too.
          const shown =
            worked > 0 || (dateKey <= date.today && expected > absence);
          const difference = worked + absence - expected;
          const leaveCode = leaveCodes[dateKey];
          const markers = [
            ...(onLeave
              ? [
                  leaveCode === "sick"
                    ? {
                        Icon: BriefcaseMedical,
                        label: t("Sick Leave"),
                        className: "text-error-text",
                      }
                    : leaveCode === "unpaid"
                      ? {
                          Icon: Handshake,
                          label: t("Unpaid Leave"),
                          className: "text-info-text",
                        }
                      : {
                          Icon: Plane,
                          label: t("Leave"),
                          className: "text-info-text",
                        },
                ]
              : []),
            ...(holiday
              ? [
                  {
                    Icon: Star,
                    label: t("Holiday"),
                    className: "fill-current text-success-text",
                  },
                ]
              : []),
          ];
          return (
            <button
              type="button"
              className={`${cell} grid content-start gap-2 bg-transparent text-left font-[inherit] text-inherit hover:outline-2 hover:-outline-offset-2 hover:outline-incora-yellow focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-incora-yellow ${weekday > 5 ? "bg-[#fafafa]!" : ""}`}
              key={day}
              onClick={() => onSelectDate(dateKey)}
              aria-label={`${t("Open day")} ${dateKey}`}
            >
              <div className="flex items-center justify-between gap-1 text-(length:--text-xs)">
                <span
                  className={
                    dateKey === date.today
                      ? "rounded-md bg-incora-yellow-light px-2 py-0.5 font-semibold text-incora-yellow-dark"
                      : undefined
                  }
                  aria-current={dateKey === date.today ? "date" : undefined}
                >
                  {dayLabel.format(
                    new Date(Date.UTC(date.year, date.month - 1, day)),
                  )}
                </span>
                <div className="flex gap-1">
                  {markers.map(({ Icon, label, className }) => (
                    <Tooltip text={label} key={label} align="end">
                      <Icon
                        size={14}
                        className={className}
                        role="img"
                        aria-label={label}
                      />
                    </Tooltip>
                  ))}
                </div>
              </div>
              {shown && (
                <>
                  <Chip
                    tone={difference < 0 ? "error" : "success"}
                    // Light red, unlike the grey error chip elsewhere.
                    className={`w-full! justify-center text-(length:--text-xs)! ${difference < 0 ? "bg-error-bg!" : ""}`}
                  >
                    {signed(difference)}
                  </Chip>
                  <div className="flex justify-between gap-1 text-(length:--text-xs)">
                    <div>
                      <Tooltip text={t("Worked")}>
                        <abbr
                          className="text-[10px] text-muted no-underline"
                          aria-label={t("Worked")}
                        >
                          {t("W")}
                        </abbr>
                      </Tooltip>
                      <div>{formatHours(worked, t)}</div>
                    </div>
                    <div className="text-right">
                      <Tooltip text={t("Expected")} align="end">
                        <abbr
                          className="text-[10px] text-muted no-underline"
                          aria-label={t("Expected")}
                        >
                          {t("E")}
                        </abbr>
                      </Tooltip>
                      <div>{formatHours(expected, t)}</div>
                    </div>
                  </div>
                </>
              )}
            </button>
          );
        })}
        {Array.from(
          { length: (7 - ((blanks + monthDays) % 7)) % 7 },
          (_, index) => (
            <div className={`${cell} bg-[#fafafa]`} key={`tail-${index}`} />
          ),
        )}
      </div>
    </div>
  );
}

/** YYYY-MM of the month `offset` months from the shown one. */
function shiftMonth(date: DateContext, offset: number) {
  const shifted = new Date(Date.UTC(date.year, date.month - 1 + offset, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

function dateKeyInZone(value: string, timeZone = "Europe/Kyiv") {
  return dateKeyInTimeZone(value, timeZone) ?? "";
}

function entryOverlapsLocalDay(
  entry: TimeEntry,
  date: string,
  timeZone = "Europe/Kyiv",
) {
  const range = getDayDateRange(date, timeZone);
  if (!range) return dateKeyInZone(entry.clockIn, timeZone) === date;
  return intervalIntersectsRange(entry.clockIn, entry.clockOut, range);
}

function formatMonth(date: DateContext, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    month: "long",
    year: "numeric",
  }).format(new Date(date.year, date.month - 1, 1));
}

/** Like formatMinutes, without "0 m" on whole hours. */
function formatHours(minutes: number, t: (key: string) => string) {
  return minutes % 60 ? formatMinutes(minutes, t) : `${minutes / 60} ${t("h")}`;
}
