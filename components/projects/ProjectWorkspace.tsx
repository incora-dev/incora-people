"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderDot,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Plus,
  Pause,
  Play,
  Trash2,
  Users,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { ProjectHoursChart } from "@/components/projects/ProjectHoursChart";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormError } from "@/components/ui/FormError";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  SearchableSelect,
  employeeSelectOptions,
  type EmployeeSelectOption,
} from "@/components/ui/SearchableSelect";
import type {
  TimeProjectDetailDto,
  TimeProjectMemberDto,
} from "@/modules/admin/types";

/** Shifts a YYYY-MM key by whole months. */
export function shiftMonth(month: string, delta: number) {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

function hours(minutes: number) {
  return (minutes / 60).toFixed(1);
}

/**
 * One project: its team with the month's worked and break hours, two totals,
 * month navigation, adding and removing people, and the project's status.
 */
export function ProjectWorkspace({
  project,
  employees,
  month,
  currentMonth,
}: {
  project: TimeProjectDetailDto;
  employees: EmployeeSelectOption[];
  month: string;
  currentMonth: string;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const memberIds = project.members
    .filter((member) => member.isMember)
    .map((member) => member.employeeId);
  const totalMinutes = project.members.reduce(
    (sum, member) => sum + member.workedMinutes,
    0,
  );
  const averageMinutes = project.members.length
    ? Math.round(totalMinutes / project.members.length)
    : 0;
  const monthLabel = new Intl.DateTimeFormat(
    locale === "uk" ? "uk-UA" : "en-GB",
    { month: "long", year: "numeric", timeZone: "UTC" },
  ).format(new Date(`${month}-01T00:00:00Z`));

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    let result: { error?: string } = {};
    let ok = false;
    try {
      const response = await fetch(`/api/admin/time-projects/${project.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      ok = response.ok;
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      // The generic error below.
    }
    setBusy(false);
    if (!ok) {
      setError(t(result.error ?? "Could not update project."));
      return false;
    }
    router.refresh();
    return true;
  }

  function goToMonth(next: string) {
    router.push(
      next === currentMonth
        ? `/projects/${project.id}`
        : `/projects/${project.id}?month=${next}`,
    );
  }

  const columns = useMemo<DataTableColumn<TimeProjectMemberDto>[]>(
    () => [
      {
        key: "name",
        header: "Full name",
        minWidth: 200,
        grow: 1,
        truncate: true,
        sortValue: (member) => `${member.firstName} ${member.lastName}`,
        cell: (member) => (
          <Link
            href={`/employees/${member.employeeId}`}
            className="flex items-center gap-2"
          >
            <Avatar
              firstName={member.firstName}
              lastName={member.lastName}
              size="sm"
            />
            {member.firstName} {member.lastName}
            {!member.isMember && (
              <small className="text-muted">{t("Removed from project")}</small>
            )}
            {member.isMember && !member.active && (
              <Chip status="inactive">{t("Inactive")}</Chip>
            )}
          </Link>
        ),
      },
      {
        key: "worked",
        header: "Worked, h",
        minWidth: 110,
        align: "end",
        sortValue: (member) => member.workedMinutes,
        cell: (member) => hours(member.workedMinutes),
      },
      {
        key: "break",
        header: "Break, h",
        minWidth: 100,
        align: "end",
        sortValue: (member) => member.breakMinutes,
        cell: (member) => hours(member.breakMinutes),
      },
    ],
    [t],
  );

  // Outside the memo: the menu depends on busy and the current team.
  const menuColumn: DataTableColumn<TimeProjectMemberDto> = {
    key: "actions",
    header: "",
    width: "max-content",
    align: "end",
    exportHeader: [],
    cell: (member) =>
      member.isMember && (
        // Clicks, middle ones too, inside the menu or its dialog must not reach the row.
        <div
          onClick={(event) => event.stopPropagation()}
          onAuxClick={(event) => event.stopPropagation()}
        >
          <ActionMenu
            actions={[
              {
                icon: member.active ? Pause : Play,
                label: member.active ? t("Make inactive") : t("Make active"),
                disabled: busy,
                onClick: () =>
                  void patch({
                    memberStatus: {
                      employeeId: member.employeeId,
                      active: !member.active,
                    },
                  }),
              },
              {
                icon: Trash2,
                label: t("Delete"),
                danger: true,
                disabled: busy,
                confirmTitle: `${t("Remove from project")} ${member.firstName} ${member.lastName}?`,
                confirmText: t(
                  "Their tracked time stays in the project history.",
                ),
                onClick: () =>
                  void patch({ removeMemberIds: [member.employeeId] }),
              },
            ]}
          />
        </div>
      ),
  };

  return (
    <>
      <Link className="back-link" href="/projects">
        <ArrowLeft size={17} /> {t("Back to projects")}
      </Link>
      <PageHeader
        // `!`: PageHeader's own CSS aligns actions to the bottom and is unlayered.
        className="items-start!"
        icon={FolderDot}
        title={
          <>
            {project.name}{" "}
            <Chip status={project.active ? "active" : "inactive"}>
              {project.active ? t("Active") : t("Inactive")}
            </Chip>
          </>
        }
        description={[project.startDate, project.endDate]
          .filter(Boolean)
          .join(" – ")}
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={15} /> {t("Person")}
          </Button>
        }
      />
      {error && <FormError>{error}</FormError>}

      {project.members.length === 0 ? (
        <section className="panel">
          <EmptyState
            variant="centered"
            icon={Users}
            title={t("No people are assigned to this project")}
            action={
              <Button variant="primary" onClick={() => setAdding(true)}>
                <Plus size={15} /> {t("People")}
              </Button>
            }
          >
            <p>{t("Assign employees so they can track time on it.")}</p>
          </EmptyState>
        </section>
      ) : (
        <>
          <div className="my-4 flex flex-wrap items-center gap-2">
            <Button
              onClick={() => goToMonth(currentMonth)}
              disabled={month === currentMonth}
            >
              {t("Current month")}
            </Button>
            <Button
              variant="icon"
              aria-label={t("Previous month")}
              onClick={() => goToMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft size={16} />
            </Button>
            <Button
              variant="icon"
              aria-label={t("Next month")}
              onClick={() => goToMonth(shiftMonth(month, 1))}
            >
              <ChevronRight size={16} />
            </Button>
            <span className="capitalize">{monthLabel}</span>
          </div>
          <div className="mb-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <ProjectHoursChart
              month={month}
              monthLabel={monthLabel}
              daily={project.daily}
            />
            <div className="grid gap-4">
              <section className="panel flex flex-col gap-1 p-5">
                <p>{t("Total hours")}</p>
                <strong className="text-xl font-medium">
                  {hours(totalMinutes)} {t("h")}
                </strong>
              </section>
              <section className="panel flex flex-col gap-1 p-5">
                <p>{t("Average per employee")}</p>
                <strong className="text-xl font-medium">
                  {hours(averageMinutes)} {t("h")}
                </strong>
              </section>
            </div>
          </div>
          <DataTable
            rows={project.members}
            rowKey={(member) => member.employeeId}
            columns={[...columns, menuColumn]}
            ariaLabel={t("Project team")}
            empty={{ icon: Users, text: t("No employees found.") }}
          />
        </>
      )}

      {adding && (
        <AddPeopleDialog
          employees={employees}
          memberIds={memberIds}
          busy={busy}
          error={error}
          onClose={() => setAdding(false)}
          onSave={async (changes) => {
            if (await patch(changes)) setAdding(false);
          }}
        />
      )}
    </>
  );
}

/**
 * Multi-select of employees; Save sends who was added and who was unticked.
 * Members not in the picker (people who have left) are never removed here.
 */
function AddPeopleDialog({
  employees,
  memberIds,
  busy,
  error,
  onClose,
  onSave,
}: {
  employees: EmployeeSelectOption[];
  memberIds: number[];
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (changes: {
    addMemberIds: number[];
    removeMemberIds: number[];
  }) => void;
}) {
  const { t } = useI18n();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let ids: number[] = [];
    try {
      ids = JSON.parse(
        String(new FormData(event.currentTarget).get("employeeIds") ?? "[]"),
      ) as number[];
    } catch {
      ids = [];
    }
    onSave({
      addMemberIds: ids.filter((id) => !memberIds.includes(id)),
      removeMemberIds: memberIds.filter(
        (id) =>
          !ids.includes(id) && employees.some((employee) => employee.id === id),
      ),
    });
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog" role="dialog" aria-modal="true">
        <DialogHeader title={t("Add employees to project")} onClose={onClose} />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <div className="span-two">
              <SearchableSelect
                multiOptions
                name="employeeIds"
                defaultValue={memberIds}
                options={employeeSelectOptions(employees)}
                label={t("Employees")}
                placeholder={t("Select employees")}
                searchPlaceholder={t("Search employees")}
                emptyLabel={t("No employees found.")}
                selectedLabel={(count) =>
                  `${t("Selected employees")}: ${count}`
                }
              />
            </div>
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary" disabled={busy}>
              {t("Save")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}
