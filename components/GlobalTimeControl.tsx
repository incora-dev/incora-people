"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clock3,
  Building2,
  Coffee,
  ExternalLink,
  HousePlug,
  Play,
  Square,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { useDismissibleLayer } from "@/components/ui/useDismissibleLayer";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type {
  BreakEntryDto as BreakEntry,
  TimeEntryDto as Entry,
} from "@/modules/time/types";

import { formatTimeInZone } from "@/modules/shared/date";

export function GlobalTimeControl() {
  const { t } = useI18n();
  // Pages showing time (the Time tab) reload their data after a change here.
  const router = useRouter();
  const layerRef = useRef<HTMLDivElement>(null);
  const [entry, setEntry] = useState<Entry | undefined>();
  const [openBreak, setOpenBreak] = useState<BreakEntry | undefined>();
  const [timeZone, setTimeZone] = useState<string>();
  const [linked, setLinked] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedMode, setSelectedMode] = useState<"office" | "remote" | null>(
    null,
  );
  const [now, setNow] = useState(() => Date.now());
  const [projects, setProjects] = useState<{ id: number; name: string }[]>([]);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [note, setNote] = useState("");

  useDismissibleLayer(menuOpen, layerRef, () => setMenuOpen(false));

  useEffect(() => {
    fetch("/api/time/status")
      .then(
        async (response) =>
          (await response.json()) as {
            linked: boolean;
            timeZone?: string;
            entry?: Entry;
            openBreak?: BreakEntry;
            projects?: { id: number; name: string }[];
          },
      )
      .then((data) => {
        setLinked(data.linked);
        setTimeZone(data.timeZone);
        setEntry(data.entry);
        setSelectedMode(data.entry?.workMode ?? null);
        setOpenBreak(data.openBreak);
        setProjects(data.projects ?? []);
      })
      .catch(() => setLinked(false));
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function toggle() {
    // No message: the open menu marks the work mode as required.
    if (!entry && !selectedMode) {
      setMenuOpen(true);
      return;
    }
    setBusy(true);
    setError("");
    const response = await fetch(
      entry ? "/api/time/clock-out" : "/api/time/clock-in",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          entry ? {} : { workMode: selectedMode, projectId, note },
        ),
      },
    );
    const result = (await response.json()) as {
      entry?: Entry;
      mode?: "started" | "already_running" | "stopped" | "already_stopped";
      error?: string;
    };
    if (response.ok) {
      setNote("");
      setEntry(
        result.mode === "started" || result.mode === "already_running"
          ? result.entry
          : undefined,
      );
      if (result.mode === "stopped" || result.mode === "already_stopped") {
        setSelectedMode(null);
        setProjectId(null);
      }
      setOpenBreak(undefined);
      router.refresh();
    } else {
      setError(result.error ?? "Could not update the timer.");
      setMenuOpen(true);
    }
    setBusy(false);
  }

  async function toggleBreak() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/time/break/toggle", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        openBreak
          ? { action: "end", breakId: openBreak.id }
          : { action: "start" },
      ),
    });
    const result = (await response.json()) as {
      entry?: BreakEntry;
      mode?: "break_start" | "break_end";
      error?: string;
    };
    if (response.ok && result.entry) {
      setOpenBreak(result.mode === "break_start" ? result.entry : undefined);
      router.refresh();
    } else {
      setError(result.error ?? "Could not update the break.");
      setMenuOpen(true);
    }
    setBusy(false);
  }

  const elapsed = entry
    ? formatElapsed(now - new Date(entry.clockIn).getTime())
    : "";
  if (!linked) return null;

  return (
    <div className="dropdown-anchor global-timer" ref={layerRef}>
      <div
        className={
          entry ? "global-timer-control active" : "global-timer-control"
        }
      >
        <button
          className="timer-main"
          onClick={toggle}
          disabled={busy}
          aria-label={entry ? t("Stop time tracker") : t("Start time tracker")}
        >
          {entry ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <Play size={13} fill="currentColor" />
          )}
          <span>
            {busy
              ? t("Saving…")
              : entry
                ? openBreak
                  ? `${t("On break")} · ${elapsed}`
                  : `${t("Stop")} · ${elapsed}`
                : t("Start timer")}
          </span>
        </button>
        <button
          className="timer-menu-toggle"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={t("Time tracker options")}
        >
          <ChevronDown size={13} />
        </button>
      </div>
      {menuOpen && (
        <div className="dropdown-panel timer-menu">
          <div className="timer-menu-status">
            <Clock3 size={17} />
            <span>
              <strong>
                {entry ? t("Tracking now") : t("Timer is stopped")}
              </strong>
              <small>
                {entry
                  ? `${t("Started at")} ${timeZone ? formatTimeInZone(entry.clockIn, timeZone) : "…"} · ${elapsed}`
                  : t("Start tracking without leaving this page")}
              </small>
            </span>
          </div>
          {error && <p className="timer-error">{error}</p>}
          {!entry && (
            <div className="timer-work-mode-picker">
              <Field label={t("Project")}>
                <select
                  className="w-full"
                  value={projectId ?? ""}
                  onChange={(event) =>
                    setProjectId(
                      event.target.value ? Number(event.target.value) : null,
                    )
                  }
                >
                  <option value="">{t("No project")}</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("What are you working on?")}>
                <input
                  className="w-full"
                  value={note}
                  maxLength={500}
                  placeholder={t("Optional")}
                  onChange={(event) => setNote(event.target.value)}
                />
              </Field>
              <div className="grid">
                {/* Required like a Field's control: the same red asterisk. */}
                <span className="field-label">
                  {t("Where are you working?")}
                  <span aria-hidden className="ml-1 text-danger">
                    *
                  </span>
                </span>
                <SegmentedControl
                  block
                  ariaLabel={t("Work mode")}
                  value={selectedMode}
                  onChange={(mode) => {
                    setSelectedMode(mode);
                    setError("");
                  }}
                  options={[
                    {
                      value: "office",
                      icon: <Building2 size={15} />,
                      label: t("In office"),
                    },
                    {
                      value: "remote",
                      icon: <HousePlug size={15} />,
                      label: t("Remote"),
                    },
                  ]}
                />
              </div>
              <Button
                variant="primary"
                block
                type="button"
                disabled={!selectedMode || busy}
                onClick={toggle}
              >
                <Play size={14} fill="currentColor" /> {t("Start timer")}
              </Button>
            </div>
          )}
          {entry && (
            <button onClick={toggleBreak}>
              <Coffee size={15} />
              <span>
                <strong>{openBreak ? t("End break") : t("Start break")}</strong>
                <small>{t("Keep the work session running")}</small>
              </span>
            </button>
          )}
          <Link href="/time" onClick={() => setMenuOpen(false)}>
            <ExternalLink size={15} />
            <span>
              <strong>{t("Open timesheet")}</strong>
              <small>{t("Calendar, entries and corrections")}</small>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}

function formatElapsed(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return [hours, minutes, rest]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}
