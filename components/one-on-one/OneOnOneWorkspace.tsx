"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  MessagesSquare,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClockAlert,
  History,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/components/LocaleProvider";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { Checkbox } from "@/components/ui/Checkbox";
import {
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
  type DataTableSort,
} from "@/components/ui/DataTable";
import { DateField } from "@/components/ui/DateField";
import {
  SearchableSelect,
  employeeSelectOptions,
} from "@/components/ui/SearchableSelect";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { formatCount } from "@/lib/i18n";
import { calendarMonthDays, formatManualDate } from "@/modules/people/dates";
import { localDateKey } from "@/modules/shared/date";
import {
  countConversationsByDay,
  countOneOnOnePlansByDay,
  filterConductedConversations,
  filterAndSortOneOnOneDirectory,
  filterOneOnOnePlansByDay,
  filterOneOnOnePlansForCalendar,
  sortOneOnOneConversations,
  type OneOnOneDirectoryPlanFilter,
  type OneOnOneDirectorySort,
  type OneOnOneViewMode,
} from "@/modules/one-on-one/domain";
import { PageHeader } from "@/components/ui/PageHeader";

type Person = {
  id: number;
  firstName: string;
  lastName: string;
  jobTitle: string;
  team?: string | null;
  managerId: number | null;
  probationEnd?: string | null;
};
type Note = {
  id: string;
  noteType: string;
  body: string;
  authorUserId: number;
  recipients: {
    userId: number;
    grantSource: string;
    sourceId: string | null;
  }[];
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
};
type Meeting = {
  id: number;
  planId: number;
  employeeId: number;
  facilitatorEmail: string;
  creatorUserId: number | null;
  heldAt: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  riskStatus: string | null;
  reason: string;
  feedback: string;
  waysToSolve: string;
  canReadStructured: boolean;
  canManageMeeting: boolean;
  notes: Note[];
};
type Plan = {
  id: number;
  employeeId: number;
  facilitatorEmail: string;
  facilitatorKind: string;
  cadenceDays: number;
  active: boolean | number;
  nextDueDate: string | null;
  nextDueTime: string | null;
  lastMeetingAt: string | null;
  dueAt: string;
  overdue: boolean;
  canEdit: boolean;
  employee: Person;
  manager: Person | null;
  meetings: Meeting[];
};
type DirectoryPerson = Person & {
  status: string;
  userId: number | null;
  canManage: boolean;
  manager: Person | null;
  meetingCount: number;
  lastConversationDate: string | null;
  nextDueDate: string | null;
};
type RecipientOption = {
  userId: number;
  employeeId: number;
  firstName: string;
  lastName: string;
  jobTitle: string;
  teamUnitId: number | null;
};
type TeamOption = {
  id: number;
  name: string;
  memberCount: number;
  recipientUserIds: number[];
};
type Rule = {
  id: number;
  audience: string;
  cadenceDays: number;
  active: boolean;
};
type NoteType = "private_author" | "selected_recipients" | "employee_or_team";
type NoteDraft = {
  id: string;
  body: string;
  recipientUserIds: number[];
  includeEmployee: boolean;
  teamIds: number[];
  saved: boolean;
};

type Props = {
  plans: Plan[];
  people: Person[];
  directory: DirectoryPerson[];
  conversations: Meeting[];
  recipientOptions: RecipientOption[];
  teams: TeamOption[];
  rules: Rule[];
  canManageHr: boolean;
  currentEmail: string;
  currentName: string;
  today: string;
};

const noteTypes: NoteType[] = [
  "private_author",
  "selected_recipients",
  "employee_or_team",
];

function dateLabel(value: string | null | undefined) {
  if (!value) return "—";
  return formatManualDate(value.slice(0, 10)) || value;
}

function dueLabel(date: string | null, time?: string | null) {
  return time && date ? `${dateLabel(date)}, ${time}` : dateLabel(date);
}

function shiftMonth(monthKey: string, amount: number) {
  const [year, month] = monthKey.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1 + amount, 1));
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(monthKey: string, locale: string) {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

function personName(person?: { firstName?: string; lastName?: string } | null) {
  return `${person?.firstName ?? ""} ${person?.lastName ?? ""}`.trim();
}

function riskText(status: string | null, t: (key: string) => string) {
  if (status === "low_risk") return t("Low Risk");
  if (status === "medium_risk") return t("Medium Risk");
  if (status === "high_risk") return t("High Risk");
  if (status === "problem") return t("Problem");
  return t("Unassessed");
}

function noteTitle(type: NoteType, t: (key: string) => string) {
  if (type === "private_author") return t("For myself (manager)");
  if (type === "selected_recipients") return t("For selected person");
  return t("For employee or team");
}

function noteTypeForLegacy(note: Note) {
  return note.noteType === "legacy" ? null : (note.noteType as NoteType);
}

export function OneOnOneWorkspace({
  plans,
  people,
  directory,
  conversations,
  recipientOptions,
  teams,
  rules,
  canManageHr,
  currentEmail,
  currentName,
  today,
}: Props) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [view, setView] = useState<OneOnOneViewMode>("planned");
  const [planOpen, setPlanOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [monthKey, setMonthKey] = useState(today.slice(0, 7));
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeStatus, setEmployeeStatus] = useState("all");
  const [planFilter, setPlanFilter] =
    useState<OneOnOneDirectoryPlanFilter>("all");
  // One sort state for the "Sort" select and the table headers.
  const [directorySort, setDirectorySort] = useState<DataTableSort>({
    key: "employee",
    direction: "asc",
  });
  const employeeSort = directorySortOrder(directorySort);
  const [managerFilter, setManagerFilter] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const [planEmployeeId, setPlanEmployeeId] = useState<number | null>(null);
  const [recipientSearch, setRecipientSearch] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(
    null,
  );
  const [historyOrder, setHistoryOrder] = useState<"newest" | "oldest">(
    "newest",
  );
  const [meetingEmployeeId, setMeetingEmployeeId] = useState<number | null>(
    null,
  );
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  const [reschedulingPlan, setReschedulingPlan] = useState<Plan | null>(null);
  const [removingPlan, setRemovingPlan] = useState<Plan | null>(null);
  const [savedMeetingId, setSavedMeetingId] = useState<number | null>(null);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [expandedNote, setExpandedNote] = useState<NoteType | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<
    Partial<Record<NoteType, NoteDraft>>
  >({});
  const [noteSaving, setNoteSaving] = useState<NoteType | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const syncStarted = useRef(false);
  const createRequestId = useRef("");
  const meetingFormRef = useRef<HTMLFormElement>(null);
  const scheduleSectionRef = useRef<HTMLElement>(null);
  const employeeListRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (
      !canManageHr ||
      plans.length > 0 ||
      !rules.some((rule) => rule.active) ||
      syncStarted.current
    )
      return;
    syncStarted.current = true;
    void fetch("/api/one-on-one", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "sync" }),
    }).then((response) => {
      if (response.ok) router.refresh();
      else setError(t("Could not synchronize one-on-one plans."));
    });
  }, [canManageHr, plans.length, router, rules, t]);

  const scheduledPlans = useMemo(
    () =>
      view === "conducted"
        ? []
        : filterOneOnOnePlansForCalendar(plans, view, today),
    [plans, today, view],
  );
  const dayCounts = useMemo(
    () =>
      view === "conducted"
        ? countConversationsByDay(conversations)
        : countOneOnOnePlansByDay(scheduledPlans),
    [conversations, scheduledPlans, view],
  );
  const conductedConversations = useMemo(
    () => filterConductedConversations(conversations, selectedDay),
    [conversations, selectedDay],
  );
  const visiblePlans = useMemo(
    () => filterOneOnOnePlansByDay(scheduledPlans, selectedDay),
    [scheduledPlans, selectedDay],
  );
  const calendarDays = useMemo(() => calendarMonthDays(monthKey), [monthKey]);

  const managerOptions = useMemo(() => {
    const byId = new Map<number, string>();
    for (const person of directory) {
      if (person.manager)
        byId.set(person.manager.id, personName(person.manager));
    }
    return [...byId.entries()].sort((left, right) =>
      left[1].localeCompare(right[1], "uk"),
    );
  }, [directory]);
  const teamOptions = useMemo(
    () =>
      [
        ...new Set(
          directory
            .map((person) => person.team)
            .filter((team): team is string => Boolean(team)),
        ),
      ].sort((a, b) => a.localeCompare(b, "uk")),
    [directory],
  );
  const activePlansByEmployee = useMemo(() => {
    const byEmployee = new Map<number, Plan[]>();
    for (const plan of plans.filter((entry) => entry.active)) {
      byEmployee.set(plan.employeeId, [
        ...(byEmployee.get(plan.employeeId) ?? []),
        plan,
      ]);
    }
    for (const plansForEmployee of byEmployee.values()) {
      plansForEmployee.sort(
        (left, right) =>
          left.dueAt.localeCompare(right.dueAt) || left.id - right.id,
      );
    }
    return byEmployee;
  }, [plans]);
  const employeesWithPlan = directory.filter(
    (person) => (activePlansByEmployee.get(person.id)?.length ?? 0) > 0,
  ).length;
  const filteredDirectory = useMemo(() => {
    const candidates = directory.filter((person) => {
      if (employeeStatus === "active" && person.status === "inactive")
        return false;
      if (employeeStatus === "terminated" && person.status !== "inactive")
        return false;
      if (managerFilter && String(person.managerId ?? "") !== managerFilter)
        return false;
      if (teamFilter && person.team !== teamFilter) return false;
      return true;
    });
    return filterAndSortOneOnOneDirectory(candidates, plans, {
      query: employeeSearch,
      planFilter,
      sort: "name-asc",
      selectedDay: view === "planned" ? selectedDay : null,
      locale: locale === "uk" ? "uk-UA" : "en-US",
    });
  }, [
    directory,
    employeeSearch,
    employeeStatus,
    locale,
    managerFilter,
    planFilter,
    plans,
    selectedDay,
    teamFilter,
    view,
  ]);
  // What each directory row shows, worked out once per person: its plans
  // (or those due on the selected calendar day), the next date and status.
  const directoryRowInfo = useMemo(() => {
    const byId = new Map<number, DirectoryRowInfo>();
    for (const person of directory) {
      const personPlans = activePlansByEmployee.get(person.id) ?? [];
      const matchingPlans = selectedDay
        ? personPlans.filter((plan) => plan.dueAt === selectedDay)
        : personPlans;
      const primaryPlan = matchingPlans[0] ?? personPlans[0] ?? null;
      const nextDueDate = selectedDay
        ? (matchingPlans[0]?.dueAt ?? null)
        : person.nextDueDate;
      const status: DirectoryStatus =
        person.status === "inactive"
          ? "terminated"
          : !personPlans.length
            ? "no-plan"
            : primaryPlan && primaryPlan.dueAt < today
              ? "overdue"
              : "planned";
      byId.set(person.id, { personPlans, primaryPlan, nextDueDate, status });
    }
    return byId;
  }, [activePlansByEmployee, directory, selectedDay, today]);
  const directoryColumns = useMemo<DataTableColumn<DirectoryPerson>[]>(() => {
    const info = (person: DirectoryPerson) => directoryRowInfo.get(person.id)!;
    // Each cell keeps its small label: phones show rows as cards.
    const labelled = (label: string, content: React.ReactNode) => (
      <span className="one-on-one-cell">
        <small className="one-on-one-mobile-label">{t(label)}</small>
        {content}
      </span>
    );
    const statusLabels: Record<DirectoryStatus, string> = {
      overdue: t("Overdue"),
      planned: t("Scheduled status"),
      "no-plan": t("Without plan"),
      terminated: t("Terminated"),
    };
    return [
      {
        key: "employee",
        header: "Employee",
        minWidth: 150,
        // The id suffix keeps equal names in id order, reversed for Z–A.
        sortValue: (person) =>
          `${personName(person)}\u0000${String(person.id).padStart(10, "0")}`,
        cell: (person) =>
          labelled(
            "Employee",
            <>
              <strong>{personName(person)}</strong>
              <small>
                {person.jobTitle}
                {person.team ? ` · ${person.team}` : ""}
              </small>
            </>,
          ),
      },
      {
        key: "manager",
        header: "Responsible manager",
        sortValue: (person) =>
          personName(info(person).primaryPlan?.manager ?? person.manager),
        cell: (person) =>
          labelled(
            "Responsible manager",
            <strong>
              {personName(
                info(person).primaryPlan?.manager ?? person.manager,
              ) || "—"}
            </strong>,
          ),
      },
      {
        key: "plan",
        header: "Plan status",
        minWidth: 140,
        // Plans by cadence; people without a plan last.
        sortValue: (person) => info(person).primaryPlan?.cadenceDays ?? null,
        cell: (person) => {
          const { primaryPlan } = info(person);
          return labelled(
            "Plan status",
            <strong>
              {primaryPlan
                ? `${t("Has plan")} · ${formatCount(locale, primaryPlan.cadenceDays, { one: "день", few: "дні", many: "днів" }, { one: "day", many: "days" })}`
                : t("Without plan")}
            </strong>,
          );
        },
      },
      {
        key: "nextDate",
        header: "Next planned date",
        // No date sorts last, as in the "Nearest / Farthest" options.
        sortValue: (person) => info(person).nextDueDate,
        cell: (person) =>
          labelled(
            "Next planned date",
            <strong>
              {dueLabel(
                info(person).nextDueDate,
                info(person).primaryPlan?.nextDueTime,
              )}
            </strong>,
          ),
      },
      {
        key: "status",
        header: "Status",
        minWidth: 105,
        // A fixed rank, the same in every language.
        sortValue: (person) => DIRECTORY_STATUS_RANK[info(person).status],
        cell: (person) =>
          labelled(
            "Status",
            <strong>{statusLabels[info(person).status]}</strong>,
          ),
      },
    ];
  }, [directoryRowInfo, locale, t]);
  // Icon buttons in the pinned actions column; the label (tooltip) names
  // each schedule's cadence, so several schedules stay distinguishable.
  const directoryRowActions = (
    person: DirectoryPerson,
  ): DataTableRowAction[] => {
    const { personPlans } = directoryRowInfo.get(person.id)!;
    const actions: DataTableRowAction[] = [
      {
        icon: History,
        label: `${t("History")} · ${personName(person)}`,
        onClick: () => openEmployeeHistory(person.id),
      },
    ];
    for (const plan of personPlans)
      if (plan.canEdit)
        actions.push({
          icon: Pencil,
          label: `${t("Correct schedule")} · ${formatCount(locale, plan.cadenceDays, { one: "день", few: "дні", many: "днів" }, { one: "day", many: "days" })}`,
          onClick: () => setEditingPlan(plan),
        });
    if (!personPlans.length && person.canManage && person.status !== "inactive")
      actions.push({
        icon: CalendarPlus,
        label: t("Set up schedule"),
        onClick: () => openPlanDialog(person.id),
      });
    return actions;
  };
  const filteredEmployeesWithPlan = filteredDirectory.filter(
    (person) => (activePlansByEmployee.get(person.id)?.length ?? 0) > 0,
  ).length;
  const selectedEmployee =
    directory.find((person) => person.id === selectedEmployeeId) ?? null;
  const filteredRecipientOptions = useMemo(() => {
    const query = recipientSearch
      .trim()
      .toLocaleLowerCase(locale === "uk" ? "uk-UA" : "en-US");
    return recipientOptions.filter(
      (option) =>
        !query ||
        `${option.firstName} ${option.lastName} ${option.jobTitle}`
          .toLocaleLowerCase(locale === "uk" ? "uk-UA" : "en-US")
          .includes(query),
    );
  }, [locale, recipientOptions, recipientSearch]);
  const employeeHistory = useMemo(() => {
    if (!selectedEmployeeId) return [];
    return sortOneOnOneConversations(
      conversations.filter(
        (meeting) => meeting.employeeId === selectedEmployeeId,
      ),
      historyOrder,
    );
  }, [conversations, historyOrder, selectedEmployeeId]);
  const selectedActivePlan = meetingEmployeeId
    ? (plans.find(
        (plan) =>
          plan.employeeId === meetingEmployeeId &&
          plan.active &&
          plan.facilitatorEmail.trim().toLowerCase() ===
            currentEmail.trim().toLowerCase(),
      ) ?? null)
    : null;

  function scrollTo(ref: { current: HTMLElement | null }) {
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() =>
        ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      ),
    );
  }

  function openEmployeeDirectory() {
    setView("planned");
    setSelectedDay(null);
    setSelectedEmployeeId(null);
    scrollTo(employeeListRef);
  }

  function openEmployeeHistory(employeeId: number) {
    setView("planned");
    setSelectedDay(null);
    setSelectedEmployeeId(employeeId);
    scrollTo(employeeListRef);
  }

  function openPlanDialog(employeeId: number | null = null) {
    setPlanEmployeeId(employeeId);
    setPlanOpen(true);
  }

  function resetMeetingDialog() {
    setMeetingEmployeeId(null);
    setEditingMeeting(null);
    setSavedMeetingId(null);
    setNoteDrafts({});
    setExpandedNote(null);
    setError("");
    createRequestId.current = "";
  }

  function openNewMeeting(employeeId: number) {
    setEditingMeeting(null);
    setSavedMeetingId(null);
    setMeetingEmployeeId(employeeId);
    setNoteDrafts({});
    setExpandedNote(null);
    createRequestId.current = crypto.randomUUID();
    setError("");
  }

  function openMeetingEditor(meeting: Meeting) {
    if (!meeting.canManageMeeting) return;
    const drafts: Partial<Record<NoteType, NoteDraft>> = {};
    for (const note of meeting.notes) {
      const type = noteTypeForLegacy(note);
      if (!type) continue;
      drafts[type] = {
        id: note.id,
        body: note.body,
        recipientUserIds: note.recipients
          .filter((entry) => entry.grantSource === "person")
          .map((entry) => entry.userId),
        includeEmployee: note.recipients.some(
          (entry) => entry.grantSource === "employee",
        ),
        teamIds: [
          ...new Set(
            note.recipients
              .filter((entry) => entry.grantSource === "team")
              .map((entry) => Number(entry.sourceId))
              .filter(Number.isFinite),
          ),
        ],
        saved: true,
      };
    }
    setEditingMeeting(meeting);
    setSavedMeetingId(meeting.id);
    setMeetingEmployeeId(meeting.employeeId);
    setNoteDrafts(drafts);
    setExpandedNote(null);
    setError("");
  }

  function ensureDraft(type: NoteType) {
    setNoteDrafts((current) => ({
      ...current,
      [type]: current[type] ?? {
        id: crypto.randomUUID(),
        body: "",
        recipientUserIds: [],
        includeEmployee: false,
        teamIds: [],
        saved: false,
      },
    }));
    setExpandedNote((current) => (current === type ? null : type));
  }

  function setDraft(type: NoteType, patch: Partial<NoteDraft>) {
    setNoteDrafts((current) => ({
      ...current,
      [type]: {
        id: current[type]?.id ?? crypto.randomUUID(),
        body: current[type]?.body ?? "",
        recipientUserIds: current[type]?.recipientUserIds ?? [],
        includeEmployee: current[type]?.includeEmployee ?? false,
        teamIds: current[type]?.teamIds ?? [],
        saved: current[type]?.saved ?? false,
        ...patch,
      },
    }));
  }

  function meetingValues(form: HTMLFormElement) {
    const values = new FormData(form);
    return {
      heldAt: String(values.get("heldAt") ?? ""),
      riskStatus: String(values.get("riskStatus") ?? "") || null,
      reason: String(values.get("reason") ?? "").trim(),
      feedback: String(values.get("feedback") ?? "").trim(),
      waysToSolve: String(values.get("waysToSolve") ?? "").trim(),
      cadenceDays: Number(values.get("cadenceDays") ?? 30),
    };
  }

  async function ensureMeetingSaved() {
    if (savedMeetingId) return savedMeetingId;
    const form = meetingFormRef.current;
    if (!form || !form.reportValidity()) return null;
    const values = meetingValues(form);
    const response = await fetch("/api/one-on-one", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "meeting",
        requestId: createRequestId.current || crypto.randomUUID(),
        employeeId: meetingEmployeeId,
        ...(selectedActivePlan ? { planId: selectedActivePlan.id } : {}),
        ...values,
        notes: "",
        sharedWithEmployee: false,
        sharedWithManager: false,
      }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      meeting?: { id: number };
      error?: string;
    };
    if (!response.ok || !result.meeting?.id) {
      setError(result.error ?? t("Could not save the conversation."));
      return null;
    }
    setSavedMeetingId(result.meeting.id);
    setMessage(t("Conversation saved. Notes can now be saved separately."));
    router.refresh();
    return result.meeting.id;
  }

  async function saveNote(type: NoteType) {
    if (noteSaving) return;
    const draft = noteDrafts[type];
    if (!draft?.body.trim()) {
      setError(t("Enter note text before saving."));
      return;
    }
    setError("");
    setNoteSaving(type);
    try {
      const meetingId = await ensureMeetingSaved();
      if (!meetingId) return;
      const response = await fetch("/api/one-on-one", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "note.save",
          noteId: draft.id,
          meetingId,
          noteType: type,
          body: draft.body,
          recipientUserIds: draft.recipientUserIds,
          includeEmployee: draft.includeEmployee,
          teamIds: draft.teamIds,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        noteId?: string;
        error?: string;
      };
      if (!response.ok)
        throw new Error(result.error ?? t("Could not save note."));
      setDraft(type, { id: result.noteId ?? draft.id, saved: true });
      setMessage(t("Note and sharing access saved."));
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : t("Could not save note."),
      );
    } finally {
      setNoteSaving(null);
    }
  }

  async function submitMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const values = meetingValues(event.currentTarget);
      if (editingMeeting) {
        const response = await fetch("/api/one-on-one", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "meeting.update",
            meetingId: editingMeeting.id,
            ...values,
          }),
        });
        const result = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        if (!response.ok)
          throw new Error(result.error ?? t("Could not update conversation."));
        setMessage(t("Conversation details updated."));
      } else if (!savedMeetingId) {
        const created = await ensureMeetingSaved();
        if (!created) return;
      } else {
        const response = await fetch("/api/one-on-one", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "meeting.update",
            meetingId: savedMeetingId,
            ...values,
          }),
        });
        const result = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        if (!response.ok)
          throw new Error(result.error ?? t("Could not update conversation."));
        setMessage(t("Conversation details updated."));
      }
      resetMeetingDialog();
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : t("Could not save the conversation."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function deleteMeeting(meeting: Meeting) {
    if (!meeting.canManageMeeting) return;
    if (
      !window.confirm(
        t(
          "Remove this conversation from ordinary history? The audit record will be retained.",
        ),
      )
    )
      return;
    const response = await fetch("/api/one-on-one", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "meeting.delete", meetingId: meeting.id }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    if (!response.ok)
      setError(result.error ?? t("Could not remove conversation."));
    else {
      setMessage(t("Conversation removed from ordinary history."));
      router.refresh();
    }
  }

  async function submitPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/one-on-one", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "plan",
          employeeId: form.get("employeeId"),
          cadenceDays: form.get("cadenceDays"),
          active: true,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok)
        throw new Error(result.error ?? t("Could not save one-on-one plan."));
      setPlanOpen(false);
      setPlanEmployeeId(null);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : t("Could not save one-on-one plan."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitPlanCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingPlan) return;
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/one-on-one", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "plan.update",
          planId: editingPlan.id,
          nextDueDate: form.get("nextDueDate"),
          cadenceDays: form.get("cadenceDays"),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok)
        throw new Error(result.error ?? t("Could not update schedule."));
      setEditingPlan(null);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : t("Could not update schedule."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitReschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reschedulingPlan || busy) return;
    const form = new FormData(event.currentTarget);
    await sendPlanCommand(
      {
        action: "plan.update",
        planId: reschedulingPlan.id,
        nextDueDate: form.get("nextDueDate"),
        nextDueTime: form.get("nextDueTime"),
        cadenceDays: reschedulingPlan.cadenceDays,
      },
      "Conversation rescheduled.",
      "Could not update schedule.",
    );
  }

  async function removePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!removingPlan || busy) return;
    await sendPlanCommand(
      { action: "plan.delete", planId: removingPlan.id },
      "Overdue conversation deleted.",
      "Could not delete the conversation.",
    );
  }

  async function sendPlanCommand(
    command: Record<string, unknown>,
    success: string,
    failure: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/one-on-one", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(command),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? failure);
      closePlanActionDialogs();
      setMessage(t(success));
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : failure);
    } finally {
      setBusy(false);
    }
  }

  function closePlanActionDialogs() {
    setReschedulingPlan(null);
    setRemovingPlan(null);
    setError("");
  }

  async function submitRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/one-on-one", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "rule",
        audience: form.get("audience"),
        cadenceDays: form.get("cadenceDays"),
        active: true,
      }),
    });
    if (response.ok) router.refresh();
    else {
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      setError(result.error ?? t("Could not save rule."));
    }
  }

  const activeMeetingEmployee =
    directory.find((person) => person.id === meetingEmployeeId) ?? null;
  const meetingDialogOpen = meetingEmployeeId !== null;

  return (
    <>
      <PageHeader
        icon={MessagesSquare}
        title={t("One-on-one meetings")}
        actions={
          people.length > 0 && (
            <Button variant="primary" onClick={() => openPlanDialog()}>
              <Plus size={16} /> {t("Set up one-on-one")}
            </Button>
          )
        }
      />

      <section className="one-on-one-summary">
        <button
          className={`panel one-on-one-summary-card ${view === "planned" ? "selected" : ""}`}
          onClick={openEmployeeDirectory}
        >
          <Users />
          <strong>{directory.length}</strong>
          <span>{t("Employees")}</span>
          <small>
            {employeesWithPlan} {t("with a schedule")}
          </small>
        </button>
        <button
          className={`panel one-on-one-summary-card warning ${view === "overdue" ? "selected" : ""}`}
          onClick={() => {
            setView("overdue");
            setSelectedDay(null);
            scrollTo(scheduleSectionRef);
          }}
        >
          <ClockAlert />
          <strong>
            {plans.filter((plan) => plan.active && plan.dueAt < today).length}
          </strong>
          <span>{t("Overdue meetings")}</span>
        </button>
      </section>

      {canManageHr && (
        <section className="panel one-on-one-rules">
          <header className="one-on-one-rules-heading">
            <div>
              <h2>{t("HR cadence rules")}</h2>
              {!rulesExpanded && (
                <p>
                  {(["developers", "managers", "probation"] as const)
                    .map((audience) => {
                      const rule = rules.find(
                        (entry) => entry.audience === audience,
                      );
                      const days =
                        rule?.cadenceDays ??
                        (audience === "probation" ? 14 : 30);
                      return `${t(audience)}: ${days} ${t("days")}`;
                    })
                    .join(" · ")}
                </p>
              )}
            </div>
            <Button
              variant="ghost"
              type="button"
              aria-expanded={rulesExpanded}
              aria-controls="one-on-one-cadence-rule-rows"
              onClick={() => setRulesExpanded((expanded) => !expanded)}
            >
              {rulesExpanded ? t("Collapse") : t("Edit")}
            </Button>
          </header>
          {rulesExpanded && (
            <div
              id="one-on-one-cadence-rule-rows"
              className="one-on-one-rule-rows"
            >
              {["developers", "managers", "probation"].map((audience) => {
                const rule = rules.find((entry) => entry.audience === audience);
                return (
                  <form key={audience} onSubmit={submitRule}>
                    <input type="hidden" name="audience" value={audience} />
                    <strong>{t(audience)}</strong>
                    <label>
                      {t("Every")}{" "}
                      <input
                        name="cadenceDays"
                        type="number"
                        min="7"
                        max="365"
                        defaultValue={
                          rule?.cadenceDays ??
                          (audience === "probation" ? 14 : 30)
                        }
                      />{" "}
                      {t("days")}
                    </label>
                    <Button variant="ghost">{t("Save")}</Button>
                  </form>
                );
              })}
            </div>
          )}
        </section>
      )}

      {message && (
        <p className="settings-toast">
          <CheckCircle2 size={14} /> {message}
        </p>
      )}
      {error && <FormError>{t(error)}</FormError>}

      <section
        ref={scheduleSectionRef}
        className="panel one-on-one-schedule-workspace"
      >
        <div
          className="one-on-one-mode-buttons"
          role="group"
          aria-label={t("Conversation calendar mode")}
        >
          <Button
            variant={view === "planned" ? "primary" : "secondary"}
            onClick={() => {
              setView("planned");
              setSelectedDay(null);
            }}
          >
            {t("Scheduled")}
          </Button>
          <Button
            variant={view === "overdue" ? "primary" : "secondary"}
            onClick={() => {
              setView("overdue");
              setSelectedDay(null);
            }}
          >
            {t("Overdue mode")}
          </Button>
          <Button
            variant={view === "conducted" ? "primary" : "secondary"}
            onClick={() => {
              setView("conducted");
              setSelectedDay(null);
            }}
          >
            {t("Conducted")}
          </Button>
        </div>
        <div className="one-on-one-calendar-heading">
          <h2>
            {view === "planned"
              ? t("Planned conversations")
              : view === "overdue"
                ? t("Overdue conversations")
                : t("Conducted conversations")}
          </h2>
          <p>
            {view === "conducted"
              ? t("The calendar shows the days conversations were held.")
              : t(
                  "The date shown is the next required conversation due date; a time appears only after rescheduling.",
                )}
          </p>
        </div>
        <div
          className="one-on-one-calendar"
          aria-label={monthLabel(monthKey, locale)}
        >
          <header>
            <Button
              variant="icon"
              aria-label={t("Previous month")}
              onClick={() => setMonthKey((value) => shiftMonth(value, -1))}
            >
              <ChevronLeft size={17} />
            </Button>
            <strong>{monthLabel(monthKey, locale)}</strong>
            <Button
              variant="icon"
              aria-label={t("Next month")}
              onClick={() => setMonthKey((value) => shiftMonth(value, 1))}
            >
              <ChevronRight size={17} />
            </Button>
          </header>
          <div className="one-on-one-calendar-grid">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <span className="one-on-one-weekday" key={day}>
                {t(day)}
              </span>
            ))}
            {calendarDays.map((day) => {
              const count = dayCounts.get(day) ?? 0;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() =>
                    setSelectedDay((current) => (current === day ? null : day))
                  }
                  className={`one-on-one-calendar-day ${day.slice(0, 7) !== monthKey ? "outside-month" : ""} ${day === today ? "today" : ""} ${selectedDay === day ? "selected" : ""} ${count ? "has-events" : ""}`}
                  aria-pressed={selectedDay === day}
                  aria-label={`${dateLabel(day)}${count ? ` · ${formatCount(locale, count, { one: "зустріч", few: "зустрічі", many: "зустрічей" }, { one: "conversation", many: "conversations" })}` : ""}`}
                >
                  <span>{Number(day.slice(8))}</span>
                  {count > 0 && <small>{count}</small>}
                </button>
              );
            })}
          </div>
        </div>
        {view === "overdue" && (
          <>
            <div className="one-on-one-calendar-list-heading">
              <div>
                <h3>
                  {selectedDay
                    ? `${t("Conversations for")} ${dateLabel(selectedDay)}`
                    : t("Overdue conversations")}
                </h3>
                <span>{conversationCount(visiblePlans.length, locale)}</span>
              </div>
              {selectedDay && (
                <Button variant="ghost" onClick={() => setSelectedDay(null)}>
                  {t("Clear day filter")}
                </Button>
              )}
            </div>
            <div className="one-on-one-overdue-grid">
              {visiblePlans.map((plan) => (
                <article
                  className={`panel one-on-one-card ${view === "overdue" ? "overdue" : ""}`}
                  key={plan.id}
                >
                  <header>
                    <div>
                      <h3>{personName(plan.employee)}</h3>
                      <p>
                        {plan.employee.jobTitle}
                        {plan.employee.team ? ` · ${plan.employee.team}` : ""}
                      </p>
                    </div>
                    <Chip status={view}>
                      {view === "overdue" ? t("Overdue") : t("Scheduled")}
                    </Chip>
                  </header>
                  <dl>
                    <div>
                      <dt>{t("Next conversation due by")}</dt>
                      <dd>{dueLabel(plan.dueAt, plan.nextDueTime)}</dd>
                    </div>
                    <div>
                      <dt>{t("Responsible manager")}</dt>
                      <dd>
                        {personName(plan.manager) ||
                          (plan.facilitatorKind === "hr"
                            ? t("HR")
                            : t("Not specified"))}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Previous conversation")}</dt>
                      <dd>{dateLabel(plan.lastMeetingAt)}</dd>
                    </div>
                    <div>
                      <dt>{t("Recurrence")}</dt>
                      <dd>
                        {formatCount(
                          locale,
                          plan.cadenceDays,
                          { one: "день", few: "дні", many: "днів" },
                          { one: "day", many: "days" },
                        )}
                      </dd>
                    </div>
                  </dl>
                  <div className="one-on-one-card-actions">
                    <Button
                      variant="ghost"
                      onClick={() => openEmployeeHistory(plan.employeeId)}
                    >
                      {t("Open employee history")}
                    </Button>
                    {plan.canEdit && (
                      <>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setError("");
                            setReschedulingPlan(plan);
                          }}
                        >
                          {t("Reschedule")}
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => {
                            setError("");
                            setRemovingPlan(plan);
                          }}
                        >
                          {t("Delete")}
                        </Button>
                      </>
                    )}
                  </div>
                </article>
              ))}
              {!visiblePlans.length && (
                <EmptyState>
                  {selectedDay
                    ? t("No conversations on this day.")
                    : t("No overdue conversations.")}
                </EmptyState>
              )}
            </div>
          </>
        )}
        {view === "conducted" && (
          <>
            <div className="one-on-one-calendar-list-heading">
              <div>
                <h3>
                  {selectedDay
                    ? `${t("Conversations for")} ${dateLabel(selectedDay)}`
                    : t("Conducted conversations")}
                </h3>
                <span>
                  {conversationCount(conductedConversations.length, locale)}
                </span>
              </div>
              {selectedDay && (
                <Button variant="ghost" onClick={() => setSelectedDay(null)}>
                  {t("Clear day filter")}
                </Button>
              )}
            </div>
            <div className="one-on-one-overdue-grid">
              {conductedConversations.map((meeting) => {
                const employee = directory.find(
                  (person) => person.id === meeting.employeeId,
                );
                const author = directory.find(
                  (person) => person.userId === meeting.creatorUserId,
                );
                return (
                  <article className="panel one-on-one-card" key={meeting.id}>
                    <header>
                      <div>
                        <h3>{personName(employee)}</h3>
                        <p>
                          {employee?.jobTitle}
                          {employee?.team ? ` · ${employee.team}` : ""}
                        </p>
                      </div>
                      <Chip status="finalized">{t("Conducted status")}</Chip>
                    </header>
                    <dl>
                      <div>
                        <dt>{t("Feedback date")}</dt>
                        <dd>{dateLabel(meeting.heldAt)}</dd>
                      </div>
                      <div>
                        <dt>{t("Manager")}</dt>
                        <dd>
                          {personName(author) || meeting.facilitatorEmail}
                        </dd>
                      </div>
                      {meeting.canReadStructured && (
                        <div>
                          <dt>{t("Risk status")}</dt>
                          <dd>{riskText(meeting.riskStatus, t)}</dd>
                        </div>
                      )}
                    </dl>
                    <div className="one-on-one-card-actions">
                      <Button
                        variant="ghost"
                        onClick={() => openEmployeeHistory(meeting.employeeId)}
                      >
                        {t("Open employee history")}
                      </Button>
                    </div>
                  </article>
                );
              })}
              {!conductedConversations.length && (
                <EmptyState>
                  {selectedDay
                    ? t("No conversations on this day.")
                    : t("No conducted conversations yet.")}
                </EmptyState>
              )}
            </div>
          </>
        )}
      </section>

      {view === "planned" && (
        <section
          ref={employeeListRef}
          tabIndex={-1}
          className="panel one-on-one-employees-panel"
        >
          <header className="one-on-one-employees-heading">
            <div>
              <p className="eyebrow">{t("One-on-one")}</p>
              <h2>
                {selectedEmployee
                  ? personName(selectedEmployee)
                  : t("Employees")}
              </h2>
              <p>
                {selectedEmployee
                  ? t(
                      "Recorded conversation history, newest added first by default.",
                    )
                  : selectedDay
                    ? `${t("Showing plans due on")} ${dateLabel(selectedDay)}`
                    : t(
                        "Accessible employees, including people with no recorded conversations.",
                      )}
              </p>
            </div>
            {selectedEmployee && (
              <Button
                variant="ghost"
                onClick={() => setSelectedEmployeeId(null)}
              >
                {t("Back to employees")}
              </Button>
            )}
          </header>
          {!selectedEmployee ? (
            <>
              <div className="one-on-one-employee-filters">
                <input
                  type="search"
                  value={employeeSearch}
                  onChange={(event) => setEmployeeSearch(event.target.value)}
                  placeholder={t("Search employees")}
                  aria-label={t("Search employees")}
                />
                <select
                  value={employeeStatus}
                  onChange={(event) => setEmployeeStatus(event.target.value)}
                  aria-label={t("Employment status")}
                >
                  <option value="all">{t("All")}</option>
                  <option value="active">{t("Active")}</option>
                  <option value="terminated">{t("Terminated")}</option>
                </select>
                <select
                  value={planFilter}
                  onChange={(event) =>
                    setPlanFilter(
                      event.target.value as OneOnOneDirectoryPlanFilter,
                    )
                  }
                  aria-label={t("Filter by one-on-one schedule")}
                >
                  <option value="all">{t("All schedule states")}</option>
                  <option value="has-plan">{t("Has plan")}</option>
                  <option value="no-plan">{t("Without plan")}</option>
                </select>
                <select
                  value={employeeSort ?? "column"}
                  onChange={(event) =>
                    setDirectorySort(
                      directorySortFor(
                        event.target.value as OneOnOneDirectorySort,
                      ),
                    )
                  }
                  aria-label={t("Sort one-on-one employees")}
                >
                  {/* Shown while another column header sorts. */}
                  {!employeeSort && (
                    <option value="column" disabled>
                      {t(
                        directoryColumns.find(
                          (column) => column.key === directorySort.key,
                        )?.header ?? "Sort one-on-one employees",
                      )}{" "}
                      {directorySort.direction === "asc" ? "↑" : "↓"}
                    </option>
                  )}
                  <option value="name-asc">{t("Name: A–Z")}</option>
                  <option value="name-desc">{t("Name: Z–A")}</option>
                  <option value="date-asc">{t("Nearest one-on-one")}</option>
                  <option value="date-desc">{t("Farthest one-on-one")}</option>
                </select>
                <select
                  value={managerFilter}
                  onChange={(event) => setManagerFilter(event.target.value)}
                  aria-label={t("Manager filter")}
                >
                  <option value="">{t("All managers")}</option>
                  {managerOptions.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  value={teamFilter}
                  onChange={(event) => setTeamFilter(event.target.value)}
                  aria-label={t("Team filter")}
                >
                  <option value="">{t("All teams")}</option>
                  {teamOptions.map((team) => (
                    <option key={team} value={team}>
                      {team}
                    </option>
                  ))}
                </select>
                <span>
                  {formatCount(
                    locale,
                    filteredDirectory.length,
                    {
                      one: "працівник",
                      few: "працівники",
                      many: "працівників",
                    },
                    { one: "employee", many: "employees" },
                  )}{" "}
                  · {filteredEmployeesWithPlan} {t("with a schedule")}
                </span>
                {selectedDay && (
                  <Button variant="ghost" onClick={() => setSelectedDay(null)}>
                    {t("Clear day filter")}
                  </Button>
                )}
              </div>
              <DataTable
                className="one-on-one-table"
                rows={filteredDirectory}
                sizeRows={directory}
                rowKey={(person) => person.id}
                columns={directoryColumns}
                ariaLabel={t("Employee one-on-one schedules")}
                sort={directorySort}
                onSortChange={setDirectorySort}
                pageSize={false}
                rowActions={directoryRowActions}
                empty={{
                  icon: Users,
                  text: t("No employees match these filters."),
                }}
              />
            </>
          ) : (
            <>
              <div className="one-on-one-history-toolbar">
                <span>
                  {selectedEmployee.jobTitle}
                  {selectedEmployee.team
                    ? ` · ${selectedEmployee.team}`
                    : ""} · {selectedEmployee.meetingCount} {t("conversations")}
                </span>
                <div>
                  <label>{t("Sort added")}</label>
                  <select
                    value={historyOrder}
                    onChange={(event) =>
                      setHistoryOrder(event.target.value as "newest" | "oldest")
                    }
                  >
                    <option value="newest">{t("Newest first")}</option>
                    <option value="oldest">{t("Oldest first")}</option>
                  </select>
                  {selectedEmployee.canManage && (
                    <Button
                      variant="primary"
                      onClick={() => openNewMeeting(selectedEmployee.id)}
                    >
                      <Plus size={15} /> {t("Record conversation")}
                    </Button>
                  )}
                </div>
              </div>
              <div className="one-on-one-conversation-history">
                {employeeHistory.map((meeting) => (
                  <article
                    className="panel one-on-one-conversation-card"
                    key={meeting.id}
                  >
                    <header>
                      <div>
                        <h3>
                          {t("Conversation")} · {dateLabel(meeting.heldAt)}
                        </h3>
                        <p>
                          {t("Added")}:{" "}
                          {new Date(meeting.createdAt).toLocaleString(
                            locale === "uk" ? "uk-UA" : "en-US",
                          )}
                        </p>
                      </div>
                      {meeting.canReadStructured && (
                        <Chip status={meeting.riskStatus ?? "unassessed"}>
                          {riskText(meeting.riskStatus, t)}
                        </Chip>
                      )}
                    </header>
                    {meeting.canReadStructured ? (
                      <dl className="one-on-one-feedback-fields">
                        <div>
                          <dt>{t("Feedback date")}</dt>
                          <dd>{dateLabel(meeting.heldAt)}</dd>
                        </div>
                        <div>
                          <dt>{t("Manager")}</dt>
                          <dd>
                            {personName(
                              directory.find(
                                (person) =>
                                  person.userId === meeting.creatorUserId,
                              ),
                            ) || meeting.facilitatorEmail}
                          </dd>
                        </div>
                        <div>
                          <dt>{t("Risk status")}</dt>
                          <dd>{riskText(meeting.riskStatus, t)}</dd>
                        </div>
                        <div>
                          <dt>{t("Reason")}</dt>
                          <dd>{meeting.reason || "—"}</dd>
                        </div>
                        <div>
                          <dt>{t("Feedback")}</dt>
                          <dd>{meeting.feedback || "—"}</dd>
                        </div>
                        <div>
                          <dt>{t("Ways to solve")}</dt>
                          <dd>{meeting.waysToSolve || "—"}</dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="one-on-one-private-summary">
                        {t(
                          "Private conversation details are not available to this account.",
                        )}
                      </p>
                    )}
                    {meeting.notes.map((note) => (
                      <section className="one-on-one-note-view" key={note.id}>
                        <strong>
                          {note.noteType === "legacy"
                            ? t("Legacy note (original sharing preserved)")
                            : noteTitle(note.noteType as NoteType, t)}
                        </strong>
                        <p>{note.body}</p>
                        {note.canEdit && (
                          <small>
                            {t("Shared recipients")}:{" "}
                            {note.recipients.length
                              ? note.recipients
                                  .map((recipient) =>
                                    recipientName(
                                      recipient.userId,
                                      recipientOptions,
                                    ),
                                  )
                                  .filter(Boolean)
                                  .join(", ")
                              : t("No recipients")}
                          </small>
                        )}
                      </section>
                    ))}
                    {meeting.canManageMeeting && (
                      <div className="one-on-one-card-actions">
                        <Button
                          variant="secondary"
                          onClick={() => openMeetingEditor(meeting)}
                        >
                          {t("Edit conversation")}
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => void deleteMeeting(meeting)}
                        >
                          {t("Remove from history")}
                        </Button>
                      </div>
                    )}
                  </article>
                ))}
                {!employeeHistory.length && (
                  <EmptyState>
                    {t(
                      "No conversations have been recorded for this employee yet.",
                    )}
                  </EmptyState>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {planOpen && (
        <DialogBackdrop
          onClose={() => {
            setPlanOpen(false);
            setPlanEmployeeId(null);
          }}
        >
          <form className="dialog compact-dialog" onSubmit={submitPlan}>
            <DialogHeader title={t("Set up one-on-one")} />
            <DialogBody className="form-grid">
              <Field label={t("Employee")} className="span-two">
                <SearchableSelect
                  name="employeeId"
                  options={employeeSelectOptions(people)}
                  defaultValue={planEmployeeId}
                  required
                  placeholder={t("Select employee")}
                  searchPlaceholder={t("Search by name or position")}
                  emptyLabel={t("No employees found.")}
                />
              </Field>
              <Field label={t("Cadence in days")}>
                <input
                  name="cadenceDays"
                  type="number"
                  min="7"
                  max="365"
                  defaultValue="30"
                  required
                />
              </Field>
            </DialogBody>
            <DialogActions>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setPlanOpen(false);
                  setPlanEmployeeId(null);
                }}
              >
                {t("Cancel")}
              </Button>
              <Button variant="primary" disabled={busy}>
                {busy ? t("Saving…") : t("Save")}
              </Button>
            </DialogActions>
          </form>
        </DialogBackdrop>
      )}

      {editingPlan && (
        <DialogBackdrop onClose={() => setEditingPlan(null)}>
          <form
            className="dialog compact-dialog"
            onSubmit={submitPlanCorrection}
          >
            <DialogHeader title={t("Correct conversation schedule")} />
            <DialogBody className="form-grid">
              <p className="span-two">
                {personName(editingPlan.employee)} ·{" "}
                {t("This is a due-by date, not a confirmed appointment time.")}
              </p>
              <DateField
                name="nextDueDate"
                label={t("Next conversation due by")}
                value={editingPlan.dueAt}
                required
              />
              <Field label={t("Recurrence in days")}>
                <input
                  name="cadenceDays"
                  type="number"
                  min="7"
                  max="365"
                  defaultValue={editingPlan.cadenceDays}
                  required
                />
              </Field>
            </DialogBody>
            <DialogActions>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditingPlan(null)}
              >
                {t("Cancel")}
              </Button>
              <Button variant="primary" disabled={busy}>
                {t("Save schedule")}
              </Button>
            </DialogActions>
          </form>
        </DialogBackdrop>
      )}

      {reschedulingPlan && (
        <DialogBackdrop onClose={closePlanActionDialogs}>
          <form className="dialog compact-dialog" onSubmit={submitReschedule}>
            <DialogHeader title={t("Reschedule conversation")} />
            <DialogBody className="form-grid">
              <p className="span-two">
                {personName(reschedulingPlan.employee)}
              </p>
              <DateField
                name="nextDueDate"
                label={t("New date")}
                min={today}
                required
              />
              <Field label={t("Time")}>
                <input name="nextDueTime" type="time" required />
              </Field>
              {error && <FormError className="span-two">{t(error)}</FormError>}
            </DialogBody>
            <DialogActions>
              <Button
                type="button"
                variant="ghost"
                onClick={closePlanActionDialogs}
              >
                {t("Cancel")}
              </Button>
              <Button variant="primary" disabled={busy}>
                {busy ? t("Saving…") : t("Reschedule")}
              </Button>
            </DialogActions>
          </form>
        </DialogBackdrop>
      )}

      {removingPlan && (
        <DialogBackdrop onClose={closePlanActionDialogs}>
          <form className="dialog compact-dialog" onSubmit={removePlan}>
            <DialogHeader title={t("Delete overdue conversation")} />
            <DialogBody className="form-grid">
              <p className="span-two">
                {personName(removingPlan.employee)} ·{" "}
                {dueLabel(removingPlan.dueAt, removingPlan.nextDueTime)}
              </p>
              <p className="span-two">
                {t(
                  "The schedule will be removed and no new reminders will appear. Conversation history is kept.",
                )}
              </p>
              {error && <FormError className="span-two">{t(error)}</FormError>}
            </DialogBody>
            <DialogActions>
              <Button
                type="button"
                variant="ghost"
                onClick={closePlanActionDialogs}
              >
                {t("Cancel")}
              </Button>
              <Button variant="danger" disabled={busy}>
                {t("Delete")}
              </Button>
            </DialogActions>
          </form>
        </DialogBackdrop>
      )}

      {meetingDialogOpen && activeMeetingEmployee && (
        <DialogBackdrop onClose={resetMeetingDialog}>
          <form
            ref={meetingFormRef}
            className="dialog one-on-one-meeting-dialog"
            onSubmit={submitMeeting}
          >
            <DialogHeader
              title={
                editingMeeting
                  ? t("Edit conversation")
                  : t("Record conversation")
              }
            />
            <DialogBody className="form-grid">
              <Field label={t("Employee")} className="span-two">
                <input
                  value={`${personName(activeMeetingEmployee)} · ${activeMeetingEmployee.jobTitle}`}
                  readOnly
                />
              </Field>
              <DateField
                name="heldAt"
                label={t("Feedback date")}
                value={editingMeeting?.heldAt.slice(0, 10) ?? localDateKey()}
                required
              />
              <Field label={t("Manager / author")}>
                <input value={currentName} readOnly />
              </Field>
              <Field label={t("Risk status")}>
                <select
                  name="riskStatus"
                  defaultValue={editingMeeting?.riskStatus ?? ""}
                >
                  <option value="">{t("Unassessed")}</option>
                  <option value="low_risk">{t("Low Risk")}</option>
                  <option value="medium_risk">{t("Medium Risk")}</option>
                  <option value="high_risk">{t("High Risk")}</option>
                  <option value="problem">{t("Problem")}</option>
                </select>
              </Field>
              <Field label={t("Recurrence in days")}>
                <input
                  name="cadenceDays"
                  type="number"
                  min="7"
                  max="365"
                  defaultValue={
                    editingMeeting
                      ? (plans.find((plan) => plan.id === editingMeeting.planId)
                          ?.cadenceDays ?? 30)
                      : (selectedActivePlan?.cadenceDays ?? 30)
                  }
                  disabled={Boolean(editingMeeting)}
                  required
                />
              </Field>
              <Field label={t("Reason")} className="span-two">
                <textarea
                  name="reason"
                  rows={2}
                  maxLength={4000}
                  defaultValue={editingMeeting?.reason ?? ""}
                />
              </Field>
              <Field label={t("Feedback")} className="span-two">
                <textarea
                  name="feedback"
                  rows={3}
                  maxLength={8000}
                  defaultValue={editingMeeting?.feedback ?? ""}
                />
              </Field>
              <Field label={t("Ways to solve")} className="span-two">
                <textarea
                  name="waysToSolve"
                  rows={3}
                  maxLength={8000}
                  defaultValue={editingMeeting?.waysToSolve ?? ""}
                />
              </Field>
              <div className="one-on-one-note-editors span-two">
                <h3>{t("Conversation notes")}</h3>
                <p>
                  {t(
                    "Each note has an independent audience. Saving a note does not share the other sections.",
                  )}
                </p>
                {noteTypes.map((type, index) => {
                  const draft = noteDrafts[type];
                  const expanded = expandedNote === type;
                  return (
                    <section className="one-on-one-note-editor" key={type}>
                      <button
                        className="one-on-one-note-toggle"
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => ensureDraft(type)}
                      >
                        <span>
                          {index + 1}. {noteTitle(type, t)}
                        </span>
                        <span>
                          {draft?.saved
                            ? t("Saved")
                            : expanded
                              ? t("Close")
                              : t("Add note")}
                        </span>
                      </button>
                      {expanded && (
                        <div className="one-on-one-note-editor-body">
                          <p>
                            {type === "private_author"
                              ? t("Only the note author can read this note.")
                              : type === "selected_recipients"
                                ? t(
                                    "Only people explicitly selected below can read this note.",
                                  )
                                : t(
                                    "Choose the employee, team members and/or other people who can read this note.",
                                  )}
                          </p>
                          <Field label={t("Note text")}>
                            <textarea
                              rows={4}
                              value={draft?.body ?? ""}
                              onChange={(event) =>
                                setDraft(type, {
                                  body: event.target.value,
                                  saved: false,
                                })
                              }
                            />
                          </Field>
                          {type === "selected_recipients" && (
                            <div className="one-on-one-recipient-list">
                              <strong>{t("Select people")}</strong>
                              <input
                                type="search"
                                value={recipientSearch}
                                onChange={(event) =>
                                  setRecipientSearch(event.target.value)
                                }
                                placeholder={t("Search employees")}
                                aria-label={t("Search employees")}
                              />
                              {filteredRecipientOptions.map((option) => (
                                <Checkbox
                                  key={option.userId}
                                  checked={
                                    draft?.recipientUserIds.includes(
                                      option.userId,
                                    ) ?? false
                                  }
                                  onChange={(event) =>
                                    setDraft(type, {
                                      recipientUserIds: event.target.checked
                                        ? [
                                            ...(draft?.recipientUserIds ?? []),
                                            option.userId,
                                          ]
                                        : (
                                            draft?.recipientUserIds ?? []
                                          ).filter(
                                            (id) => id !== option.userId,
                                          ),
                                      saved: false,
                                    })
                                  }
                                >
                                  {option.firstName} {option.lastName} ·{" "}
                                  {option.jobTitle}
                                </Checkbox>
                              ))}
                            </div>
                          )}
                          {type === "employee_or_team" && (
                            <div className="one-on-one-recipient-list">
                              <strong>{t("Recipients")}</strong>
                              <input
                                type="search"
                                value={recipientSearch}
                                onChange={(event) =>
                                  setRecipientSearch(event.target.value)
                                }
                                placeholder={t("Search employees")}
                                aria-label={t("Search employees")}
                              />
                              {directory.find(
                                (person) => person.id === meetingEmployeeId,
                              )?.userId && (
                                <Checkbox
                                  checked={draft?.includeEmployee ?? false}
                                  onChange={(event) =>
                                    setDraft(type, {
                                      includeEmployee: event.target.checked,
                                      saved: false,
                                    })
                                  }
                                >
                                  {t("Conversation employee")}:{" "}
                                  {personName(activeMeetingEmployee)}
                                </Checkbox>
                              )}
                              {teams.map((team) => (
                                <Checkbox
                                  key={team.id}
                                  checked={
                                    draft?.teamIds.includes(team.id) ?? false
                                  }
                                  onChange={(event) =>
                                    setDraft(type, {
                                      teamIds: event.target.checked
                                        ? [...(draft?.teamIds ?? []), team.id]
                                        : (draft?.teamIds ?? []).filter(
                                            (id) => id !== team.id,
                                          ),
                                      saved: false,
                                    })
                                  }
                                >
                                  {t("Team")}: {team.name} · {team.memberCount}{" "}
                                  {t("people")} —{" "}
                                  {team.recipientUserIds
                                    .map((id) =>
                                      recipientName(id, recipientOptions),
                                    )
                                    .filter(Boolean)
                                    .join(", ")}
                                </Checkbox>
                              ))}
                              {filteredRecipientOptions.map((option) => (
                                <Checkbox
                                  key={option.userId}
                                  checked={
                                    draft?.recipientUserIds.includes(
                                      option.userId,
                                    ) ?? false
                                  }
                                  onChange={(event) =>
                                    setDraft(type, {
                                      recipientUserIds: event.target.checked
                                        ? [
                                            ...(draft?.recipientUserIds ?? []),
                                            option.userId,
                                          ]
                                        : (
                                            draft?.recipientUserIds ?? []
                                          ).filter(
                                            (id) => id !== option.userId,
                                          ),
                                      saved: false,
                                    })
                                  }
                                >
                                  {t("Other person")}: {option.firstName}{" "}
                                  {option.lastName}
                                </Checkbox>
                              ))}
                            </div>
                          )}
                          <div className="one-on-one-note-save-row">
                            <span>
                              {draft?.saved
                                ? t("Sharing state saved")
                                : t("Not shared until saved")}
                            </span>
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={
                                noteSaving === type || !draft?.body.trim()
                              }
                              onClick={() => void saveNote(type)}
                            >
                              {noteSaving === type
                                ? t("Saving…")
                                : draft?.saved
                                  ? t("Save note and sharing")
                                  : t("Save note")}
                            </Button>
                          </div>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
              {error && <FormError className="span-two">{t(error)}</FormError>}
              {savedMeetingId && !editingMeeting && (
                <p className="one-on-one-saved-hint span-two">
                  {t(
                    "Conversation saved. You can continue adding independent notes.",
                  )}
                </p>
              )}
            </DialogBody>
            <DialogActions>
              <Button
                type="button"
                variant="ghost"
                onClick={resetMeetingDialog}
              >
                {t("Close")}
              </Button>
              <Button variant="primary" disabled={busy}>
                {busy
                  ? t("Saving…")
                  : editingMeeting || savedMeetingId
                    ? t("Save changes")
                    : t("Save conversation")}
              </Button>
            </DialogActions>
          </form>
        </DialogBackdrop>
      )}
    </>
  );
}

function conversationCount(count: number, locale: "uk" | "en") {
  return formatCount(
    locale,
    count,
    { one: "розмова", few: "розмови", many: "розмов" },
    { one: "conversation", many: "conversations" },
  );
}

function recipientName(userId: number, recipients: RecipientOption[]) {
  const recipient = recipients.find((entry) => entry.userId === userId);
  return recipient ? `${recipient.firstName} ${recipient.lastName}` : "";
}

/** The "Sort" option for a table sort, or null for another column. */
function directorySortOrder(sort: DataTableSort): OneOnOneDirectorySort | null {
  if (sort.key === "employee")
    return sort.direction === "asc" ? "name-asc" : "name-desc";
  if (sort.key === "nextDate")
    return sort.direction === "asc" ? "date-asc" : "date-desc";
  return null;
}

function directorySortFor(order: OneOnOneDirectorySort): DataTableSort {
  if (order === "name-desc") return { key: "employee", direction: "desc" };
  if (order === "date-asc") return { key: "nextDate", direction: "asc" };
  if (order === "date-desc") return { key: "nextDate", direction: "desc" };
  return { key: "employee", direction: "asc" };
}

type DirectoryStatus = "overdue" | "planned" | "no-plan" | "terminated";

type DirectoryRowInfo = {
  personPlans: Plan[];
  primaryPlan: Plan | null;
  nextDueDate: string | null;
  status: DirectoryStatus;
};

/** Status sort order: what needs attention first. */
const DIRECTORY_STATUS_RANK: Record<DirectoryStatus, number> = {
  overdue: 0,
  planned: 1,
  "no-plan": 2,
  terminated: 3,
};
