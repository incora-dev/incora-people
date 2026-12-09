"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  Trash2,
  UserMinus,
  Users,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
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

  async function remove() {
    setBusy(true);
    setError("");
    let result: { error?: string } = {};
    let ok = false;
    try {
      const response = await fetch(`/api/admin/time-projects/${project.id}`, {
        method: "DELETE",
      });
      ok = response.ok;
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      // The generic error below.
    }
    if (ok) {
      router.push("/projects");
      return;
    }
    setBusy(false);
    setError(t(result.error ?? "Could not delete project."));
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
              <small className="text-(--muted)">
                {t("Removed from project")}
              </small>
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

  return (
    <>
      <Link className="back-link" href="/projects">
        <ArrowLeft size={17} /> {t("Back to projects")}
      </Link>
      <PageHeader
        // `!`: PageHeader's own CSS aligns actions to the bottom and is unlayered.
        className="items-start!"
        title={
          <>
            {project.name}{" "}
            <Chip status={project.active ? "active" : "inactive"}>
              {project.active ? t("Active") : t("Inactive")}
            </Chip>
          </>
        }
        description={[
          project.code,
          [project.startDate, project.endDate].filter(Boolean).join(" – "),
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <div className="flex items-center gap-2">
            <ActionMenu
              actions={[
                project.active
                  ? {
                      icon: Pause,
                      label: t("Make inactive"),
                      disabled: busy,
                      onClick: () => void patch({ active: false }),
                    }
                  : {
                      icon: Play,
                      label: t("Make active"),
                      disabled: busy,
                      onClick: () => void patch({ active: true }),
                    },
                {
                  icon: Trash2,
                  label: t("Delete"),
                  danger: true,
                  disabled: busy,
                  confirmTitle: `${t("Delete project")} ${project.name}?`,
                  confirmText: t(
                    "A project with tracked time cannot be deleted; make it inactive instead.",
                  ),
                  onClick: () => void remove(),
                },
              ]}
            />
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size={15} /> {t("Person")}
            </Button>
          </div>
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
          <div className="mb-4 grid gap-4 sm:grid-cols-2">
            <section className="panel flex flex-col gap-1 p-5">
              <p>{t("Total hours")}</p>
              <strong className="text-2xl font-medium">
                {hours(totalMinutes)}
              </strong>
            </section>
            <section className="panel flex flex-col gap-1 p-5">
              <p>{t("Average per employee")}</p>
              <strong className="text-2xl font-medium">
                {hours(averageMinutes)}
              </strong>
            </section>
          </div>
          <DataTable
            rows={project.members}
            rowKey={(member) => member.employeeId}
            columns={columns}
            ariaLabel={t("Project team")}
            rowActions={(member) =>
              member.isMember
                ? [
                    {
                      icon: UserMinus,
                      label: `${t("Remove from project")} ${member.firstName} ${member.lastName}`,
                      danger: true,
                      confirmText: t(
                        "Their tracked time stays in the project history.",
                      ),
                      disabled: busy,
                      onClick: () =>
                        void patch({
                          memberIds: memberIds.filter(
                            (id) => id !== member.employeeId,
                          ),
                        }),
                    },
                  ]
                : []
            }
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
          onSave={async (ids) => {
            if (await patch({ memberIds: ids })) setAdding(false);
          }}
        />
      )}
    </>
  );
}

/** Multi-select of employees; Save replaces the project's team. */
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
  onSave: (ids: number[]) => void;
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
    onSave(ids);
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog" role="dialog" aria-modal="true">
        <DialogHeader title={t("Add employees to project")} onClose={onClose} />
        <form className="form-grid" onSubmit={submit}>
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
              selectedLabel={(count) => `${t("Selected employees")}: ${count}`}
            />
          </div>
          {error && <FormError className="span-two">{error}</FormError>}
          <DialogActions className="span-two">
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
