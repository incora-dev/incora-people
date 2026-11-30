"use client";

import { useMemo, useState } from "react";
import { Activity, Search } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DataTable } from "@/components/ui/DataTable/DataTable";
import type { DataTableColumn } from "@/components/ui/DataTable/types";

export type AuditEventDto = {
  id: number;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: string;
};

// The latest 50 events, newest first: searchable, sortable and paged.
export function AuditSettings({ events }: { events: AuditEventDto[] }) {
  const { locale, t } = useI18n();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const visibleEvents = useMemo(() => {
    const term = query.toLocaleLowerCase().trim();
    return events.filter(
      (event) =>
        !term ||
        // Matches what the row shows, the date included.
        `${humanize(event.action)} ${event.action} ${eventDetails(event)} ${event.actorEmail} ${formatDateTime(event.createdAt, locale)}`
          .toLocaleLowerCase()
          .includes(term),
    );
  }, [events, locale, query]);
  const columns = useMemo<DataTableColumn<AuditEventDto>[]>(
    () => [
      {
        key: "event",
        header: "Event",
        minWidth: 180,
        // Event and actor share the spare width as before (1.4 : 0.8).
        grow: 1.4,
        truncate: true,
        sortValue: (event) => humanize(event.action),
        cell: (event) => (
          <span className="audit-event">
            <span className="audit-mark" />
            <span>
              <strong>{humanize(event.action)}</strong>
              <small>{eventDetails(event)}</small>
            </span>
          </span>
        ),
      },
      {
        key: "actor",
        header: "Actor",
        minWidth: 160,
        grow: 0.8,
        truncate: true,
        sortValue: (event) => event.actorEmail,
        cell: (event) => (
          <span className="audit-actor" data-label={t("Actor")}>
            {event.actorEmail}
          </span>
        ),
      },
      {
        key: "when",
        header: "When",
        minWidth: 120,
        sortValue: (event) => toIso(event.createdAt),
        cell: (event) => (
          <span className="audit-when" data-label={t("When")}>
            {formatDateTime(event.createdAt, locale)}
          </span>
        ),
      },
    ],
    [locale, t],
  );
  return (
    <section className="panel audit-panel admin-audit-panel">
      <div className="data-panel-heading">
        <div>
          <h2>{t("Audit log")}</h2>
          <span>{t("A trace of important changes in the workspace.")}</span>
        </div>
        <label className="admin-table-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder={t("Search recent events")}
            aria-label={t("Search recent events")}
          />
        </label>
      </div>
      <DataTable
        className="audit-table"
        rows={visibleEvents}
        sizeRows={events}
        rowKey={(event) => event.id}
        columns={columns}
        ariaLabel={t("Audit log")}
        // The server already sends the newest first; this shows it.
        defaultSort={{ key: "when", direction: "desc" }}
        page={page}
        onPageChange={setPage}
        empty={{
          icon: events.length ? Search : Activity,
          text: events.length
            ? t("No matching events.")
            : t("No audit events."),
        }}
      />
    </section>
  );
}

function humanize(value: string) {
  return value
    .replaceAll(".", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function eventDetails(event: AuditEventDto) {
  return event.details || `${event.entityType} #${event.entityId}`;
}

// SQLite stores "YYYY-MM-DD HH:MM:SS" in UTC.
function toIso(value: string) {
  return value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
}

function formatDateTime(value: string, locale: "uk" | "en") {
  const normalized = toIso(value);
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Kyiv",
  }).format(new Date(normalized));
}
