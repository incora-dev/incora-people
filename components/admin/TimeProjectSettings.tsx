"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BriefcaseBusiness,
  FolderDot,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { DateField } from "@/components/ui/DateField";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
} from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { TimeProjectDto } from "@/modules/admin/types";

type StatusTab = "active" | "inactive" | "all";

/**
 * Time projects: Active / Inactive / All switch, a search, and a dialog to add
 * a project. A row opens the project page; an inactive one can be restored.
 * Used in Settings (messages go to the page) and on /projects (messages show
 * inline).
 */
export function TimeProjectSettings({
  projects: initialProjects,
  onMessage,
  title,
}: {
  projects: TimeProjectDto[];
  /** On /projects: renders the page header with the New project button. */
  title?: string;
  onMessage?: (message: string, kind?: "success" | "error") => void;
}) {
  const { t } = useI18n();
  const [projects, setProjects] = useState(initialProjects);
  const [creating, setCreating] = useState(false);
  // Rows whose restore request is running. The ref blocks a second click
  // before the disabled state renders.
  const [updating, setUpdating] = useState<number[]>([]);
  const inFlight = useRef(new Set<number>());
  const [localMessage, setLocalMessage] = useState<{
    text: string;
    kind: "success" | "error";
  } | null>(null);
  const [tab, setTab] = useState<StatusTab>("active");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  function notify(text: string, kind: "success" | "error" = "success") {
    if (onMessage) onMessage(text, kind);
    else setLocalMessage({ text, kind });
  }

  async function restore(project: TimeProjectDto) {
    if (inFlight.current.has(project.id)) return;
    inFlight.current.add(project.id);
    setUpdating((ids) => [...ids, project.id]);
    let response: Response;
    let result: { error?: string } = {};
    try {
      response = await fetch(`/api/admin/time-projects/${project.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active: true }),
      });
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      notify(`${project.name}: ${t("Could not update project.")}`, "error");
      return;
    } finally {
      inFlight.current.delete(project.id);
      setUpdating((ids) => ids.filter((id) => id !== project.id));
    }
    if (response.ok) {
      setProjects((items) =>
        items.map((item) =>
          item.id === project.id ? { ...item, active: true } : item,
        ),
      );
      notify(t("Project restored."));
    } else
      notify(
        `${project.name}: ${t(result.error ?? "Could not update project.")}`,
        "error",
      );
  }

  const counts = useMemo(
    () => ({
      active: projects.filter((project) => project.active).length,
      inactive: projects.filter((project) => !project.active).length,
      all: projects.length,
    }),
    [projects],
  );

  const visibleProjects = useMemo(() => {
    const term = query.toLocaleLowerCase().trim();
    return projects.filter(
      (project) =>
        (tab === "all" || project.active === (tab === "active")) &&
        (!term ||
          `${project.code} ${project.name}`.toLocaleLowerCase().includes(term)),
    );
  }, [projects, query, tab]);

  const columns = useMemo<DataTableColumn<TimeProjectDto>[]>(
    () => [
      {
        key: "name",
        header: "Name",
        minWidth: 160,
        grow: 1,
        truncate: true,
        // By name, the order the list arrives in.
        sortValue: (project) => project.name,
        cell: (project) => (
          <strong className="font-medium">{project.name}</strong>
        ),
      },
      {
        key: "members",
        header: "Employees",
        minWidth: 110,
        align: "end",
        sortValue: (project) => project.memberCount,
        cell: (project) => project.memberCount,
      },
      {
        key: "status",
        header: "Status",
        minWidth: 110,
        sortValue: (project) => (project.active ? 0 : 1),
        cell: (project) => (
          <Chip status={project.active ? "active" : "inactive"}>
            {project.active ? t("Active") : t("Inactive")}
          </Chip>
        ),
      },
    ],
    [t],
  );

  const newProjectButton = (
    <Button variant="primary" onClick={() => setCreating(true)}>
      <Plus size={15} /> {t("New project")}
    </Button>
  );

  return (
    <>
      {title && (
        <PageHeader
          title={
            <span className="inline-flex items-center gap-2">
              <FolderDot size={20} strokeWidth={2.5} /> {title}
            </span>
          }
          actions={newProjectButton}
        />
      )}
      <section className="panel data-panel time-project-settings">
        {localMessage && (
          <p
            className={`settings-toast inline-toast${localMessage.kind === "error" ? " settings-toast-error" : ""}`}
            role={localMessage.kind === "error" ? "alert" : "status"}
          >
            {localMessage.text}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 max-[760px]:flex-col-reverse max-[760px]:items-start">
          <SegmentedControl
            ariaLabel={t("Project status")}
            value={tab}
            onChange={(value) => {
              setTab(value);
              setPage(1);
            }}
            options={[
              {
                value: "active",
                label: t("Active projects"),
                count: counts.active,
              },
              {
                value: "inactive",
                label: t("Inactive projects"),
                count: counts.inactive,
              },
              { value: "all", label: t("All"), count: counts.all },
            ]}
          />
          <label className="admin-table-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={t("Search projects")}
              aria-label={t("Search projects")}
            />
          </label>
          {!title && newProjectButton}
        </div>
        <DataTable
          className="time-project-table"
          rows={visibleProjects}
          sizeRows={projects}
          rowKey={(project) => project.id}
          columns={columns}
          ariaLabel={t("Time projects")}
          page={page}
          onPageChange={setPage}
          rowHref={(project) => `/projects/${project.id}`}
          rowClassName={(project) =>
            [
              project.active ? "" : "time-project-archived",
              updating.includes(project.id) ? "data-table-row-busy" : "",
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
          rowActions={(project) =>
            project.active
              ? []
              : [
                  {
                    icon: RotateCcw,
                    label: `${t("Restore")} ${project.name}`,
                    disabled: updating.includes(project.id),
                    onClick: () => void restore(project),
                  },
                ]
          }
          empty={{
            icon: projects.length ? Search : BriefcaseBusiness,
            text: projects.length
              ? t("No matching projects.")
              : t("No time projects yet."),
          }}
        />
        {creating && <NewProjectDialog onClose={() => setCreating(false)} />}
      </section>
    </>
  );
}

/** Name and dates; the server assigns the code. Opens the new project. */
export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [startDate, setStartDate] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    let result: { project?: { id: number }; error?: string } = {};
    try {
      const response = await fetch("/api/admin/time-projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          startDate: data.get("startDate"),
          endDate: data.get("endDate") || null,
        }),
      });
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      // The generic error below.
    }
    if (result.project) {
      router.push(`/projects/${result.project.id}`);
      return;
    }
    setBusy(false);
    setError(t(result.error ?? "Could not create project."));
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog" role="dialog" aria-modal="true">
        <DialogHeader title={t("New project")} onClose={onClose} />
        <form className="form-grid" onSubmit={submit}>
          <Field label={t("Project name")} className="span-two">
            <input name="name" minLength={2} maxLength={120} required />
          </Field>
          <DateField
            name="startDate"
            label={t("Start date")}
            required
            onValueChange={setStartDate}
          />
          <DateField
            name="endDate"
            label={t("End date")}
            min={startDate || undefined}
          />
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
