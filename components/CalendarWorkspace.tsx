"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { GlobalLeaveRequestDialog } from "@/components/LeaveRequestDialog";
import { useI18n } from "@/components/LocaleProvider";
import { getDateContext } from "@/modules/shared/date";
import { formatCount } from "@/lib/i18n";
import {
  CALENDAR_MIN_MONTH,
  clampCalendarMonth,
  groupLeaveCalendarEvents,
  type LeaveCalendarEvent,
} from "@/modules/leave/calendar";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { PageHeader } from "@/components/ui/PageHeader";
import { PanelHeading } from "@/components/ui/PanelHeading";
import { Tooltip } from "@/components/ui/Tooltip";

export function CalendarWorkspace({
  events,
  currentEmployeeId,
}: {
  events: LeaveCalendarEvent[];
  currentEmployeeId: number | null;
}) {
  const { locale, t } = useI18n();
  const current = useMemo(() => getDateContext(), []);
  const currentMonth = clampCalendarMonth(
    new Date(current.year, current.month - 1, 1),
  );
  const [month, setMonth] = useState(currentMonth);
  const [scope, setScope] = useState<"all" | "mine">("all");
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const days = Array.from(
    { length: new Date(year, monthIndex + 1, 0).getDate() },
    (_, index) => index + 1,
  );
  const visible = useMemo(() => {
    const monthStart = `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
    const monthEnd = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(days.length).padStart(2, "0")}`;
    return groupLeaveCalendarEvents(
      events.filter(
        (event) =>
          event.startDate <= monthEnd &&
          event.endDate >= monthStart &&
          (scope === "all" || event.employeeId === currentEmployeeId),
      ),
    );
  }, [currentEmployeeId, days.length, events, monthIndex, scope, year]);
  const atMinMonth = month <= CALENDAR_MIN_MONTH;

  function move(delta: number) {
    setMonth(clampCalendarMonth(new Date(year, monthIndex + delta, 1)));
  }

  return (
    <>
      <PageHeader
        icon={CalendarDays}
        title={t("Calendar")}
        actions={
          <Button
            type="button"
            variant="primary"
            onClick={() => setLeaveDialogOpen(true)}
          >
            <Plus size={16} /> {t("Request leave")}
          </Button>
        }
      />
      <div className="mb-2 flex items-center gap-1">
        <Button variant="ghost" onClick={() => setMonth(currentMonth)}>
          {t("Current month")}
        </Button>
        <Button
          variant="icon"
          onClick={() => move(-1)}
          disabled={atMinMonth}
          aria-label={t("Previous month")}
        >
          <ChevronLeft size={16} />
        </Button>
        <Button
          variant="icon"
          onClick={() => move(1)}
          aria-label={t("Next month")}
        >
          <ChevronRight size={16} />
        </Button>
        <strong className="ml-1 text-(length:--text-sm)">
          {new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en", {
            month: "long",
            year: "numeric",
          }).format(month)}
        </strong>
        <select
          className="ml-auto"
          aria-label={t("Calendar filter")}
          value={scope}
          onChange={(event) => setScope(event.target.value as "all" | "mine")}
        >
          <option value="all">{t("All departments")}</option>
          <option value="mine">{t("My calendar")}</option>
        </select>
      </div>
      <section className="panel team-calendar">
        <div
          className="team-calendar-head"
          style={{ gridTemplateColumns: `180px repeat(${days.length}, 30px)` }}
        >
          <span>{t("Employee")}</span>
          {days.map((day) => {
            const date = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
            return (
              <span
                className={date === current.today ? "today" : ""}
                key={day}
                aria-label={new Intl.DateTimeFormat(
                  locale === "uk" ? "uk-UA" : "en",
                  { day: "numeric", month: "long", year: "numeric" },
                ).format(new Date(`${date}T12:00:00`))}
              >
                {day}
              </span>
            );
          })}
        </div>
        {visible.map((person) => {
          const absenceSummary = person.absences
            .map(
              (absence) =>
                `${t(absence.typeName)} · ${absence.startDate} — ${absence.endDate}`,
            )
            .join("; ");
          return (
            <div
              className="team-calendar-row"
              role="group"
              style={{
                gridTemplateColumns: `180px repeat(${days.length}, 30px)`,
              }}
              key={person.employeeId}
              aria-label={`${person.firstName} ${person.lastName} · ${absenceSummary}`}
            >
              <span className="calendar-person">
                <Avatar
                  size="sm"
                  firstName={person.firstName}
                  lastName={person.lastName}
                />
                <span>
                  <strong>
                    {person.firstName} {person.lastName}
                  </strong>
                  <small>
                    {person.department} ·{" "}
                    {formatCount(
                      locale,
                      person.absences.length,
                      {
                        one: "відсутність",
                        few: "відсутності",
                        many: "відсутностей",
                      },
                      { one: "absence", many: "absences" },
                    )}
                  </small>
                </span>
              </span>
              {days.map((day) => {
                const date = `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const activeAbsences = person.absences.filter(
                  (absence) =>
                    date >= absence.startDate && date <= absence.endDate,
                );
                const activeSummary = activeAbsences
                  .map(
                    (absence) =>
                      `${t(absence.typeName)} · ${absence.startDate} — ${absence.endDate}`,
                  )
                  .join("; ");
                return (
                  <span
                    className={
                      date === current.today
                        ? "calendar-cell today"
                        : "calendar-cell"
                    }
                    key={day}
                  >
                    {activeAbsences.length > 0 && (
                      <Tooltip text={activeSummary}>
                        <i
                          style={{ background: activeAbsences[0].color }}
                          role="img"
                          aria-label={`${person.firstName} ${person.lastName} · ${activeSummary}`}
                        />
                      </Tooltip>
                    )}
                  </span>
                );
              })}
            </div>
          );
        })}
        {visible.length === 0 && (
          <EmptyState variant="centered">
            {t("No approved leave in this month.")}
          </EmptyState>
        )}
      </section>
      <section
        className="panel calendar-agenda"
        aria-label={t("Calendar events")}
      >
        <PanelHeading
          title={t("Calendar events")}
          description={t("Absence by person and date range")}
        />
        {visible.map((person) => {
          const absenceSummary = person.absences
            .map(
              (absence) =>
                `${t(absence.typeName)} · ${absence.startDate} — ${absence.endDate}`,
            )
            .join("; ");
          return (
            <Link
              className="calendar-agenda-item"
              href={`/employees/${person.employeeId}`}
              key={person.employeeId}
              aria-label={`${person.firstName} ${person.lastName} · ${absenceSummary}`}
            >
              <span
                className="calendar-agenda-color"
                style={{ background: person.absences[0].color }}
                aria-hidden="true"
              />
              <span>
                <strong>
                  {person.firstName} {person.lastName}
                </strong>
                <small>
                  {person.department} ·{" "}
                  {formatCount(
                    locale,
                    person.absences.length,
                    {
                      one: "відсутність",
                      few: "відсутності",
                      many: "відсутностей",
                    },
                    { one: "absence", many: "absences" },
                  )}
                </small>
              </span>
              {/* The bubble sits inside <time>: on phones <time> is a grid item. */}
              <time dateTime={person.absences[0]?.startDate}>
                <Tooltip text={absenceSummary}>
                  <span>
                    {person.absences
                      .map(
                        (absence) =>
                          `${absence.startDate} — ${absence.endDate}`,
                      )
                      .join(", ")}
                  </span>
                </Tooltip>
              </time>
            </Link>
          );
        })}
        {visible.length === 0 && (
          <EmptyState variant="centered">
            {t("No approved leave in this month.")}
          </EmptyState>
        )}
      </section>
      {leaveDialogOpen && (
        <GlobalLeaveRequestDialog onClose={() => setLeaveDialogOpen(false)} />
      )}
    </>
  );
}
