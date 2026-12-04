"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import {
  Archive,
  BriefcaseBusiness,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DataTable } from "@/components/ui/DataTable/DataTable";
import type { DataTableColumn } from "@/components/ui/DataTable/types";
import type { TimeProjectDto } from "@/modules/admin/types";
import { Button } from "@/components/ui/Button/Button";
import { Chip } from "@/components/ui/Chip/Chip";

/**
 * Time projects: a form to add one and a table of all projects. Archiving or
 * activating is a row action; archived projects stay in historical entries.
 * Used in Settings (messages go to the page) and on /projects (messages show
 * inline).
 */
export function TimeProjectSettings({
  projects: initialProjects,
  onMessage,
}: {
  projects: TimeProjectDto[];
  onMessage?: (message: string, kind?: "success" | "error") => void;
}) {
  const { t } = useI18n();
  const [projects, setProjects] = useState(initialProjects);
  const [busy, setBusy] = useState(false);
  // Rows whose archive or activate request is running. The ref blocks a
  // second click before the disabled state renders.
  const [updating, setUpdating] = useState<number[]>([]);
  const inFlight = useRef(new Set<number>());
  const [localMessage, setLocalMessage] = useState<{
    text: string;
    kind: "success" | "error";
  } | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  function notify(text: string, kind: "success" | "error" = "success") {
    if (onMessage) onMessage(text, kind);
    else setLocalMessage({ text, kind });
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const form = event.currentTarget;
    let response: Response;
    let result: { project?: TimeProjectDto; error?: string } = {};
    try {
      response = await fetch("/api/admin/time-projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
      });
      // An empty or non-JSON reply becomes the generic error below.
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      notify(t("Could not create project."), "error");
      return;
    } finally {
      setBusy(false);
    }
    if (response.ok && result.project) {
      const project = result.project;
      setProjects((items) =>
        [...items, project].sort((a, b) => a.name.localeCompare(b.name)),
      );
      form.reset();
      notify(t("Project created."));
    } else notify(t(result.error ?? "Could not create project."), "error");
  }

  async function setActive(project: TimeProjectDto) {
    if (inFlight.current.has(project.id)) return;
    inFlight.current.add(project.id);
    setUpdating((ids) => [...ids, project.id]);
    let response: Response;
    let result: { project?: TimeProjectDto; error?: string } = {};
    try {
      response = await fetch(`/api/admin/time-projects/${project.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active: !project.active }),
      });
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      notify(`${project.code}: ${t("Could not update project.")}`, "error");
      return;
    } finally {
      inFlight.current.delete(project.id);
      setUpdating((ids) => ids.filter((id) => id !== project.id));
    }
    if (response.ok && result.project) {
      const saved = result.project;
      setProjects((items) =>
        items.map((item) => (item.id === project.id ? saved : item)),
      );
      notify(project.active ? t("Project archived.") : t("Project activated."));
    } else
      notify(
        `${project.code}: ${t(result.error ?? "Could not update project.")}`,
        "error",
      );
  }

  const visibleProjects = useMemo(() => {
    const term = query.toLocaleLowerCase().trim();
    return projects.filter(
      (project) =>
        !term ||
        `${project.code} ${project.name}`.toLocaleLowerCase().includes(term),
    );
  }, [projects, query]);

  const columns = useMemo<DataTableColumn<TimeProjectDto>[]>(
    () => [
      {
        key: "project",
        header: "Project",
        minWidth: 160,
        grow: 1,
        truncate: true,
        // By name, the order the list arrives in.
        sortValue: (project) => project.name,
        cell: (project) => (
          <span className="time-project-cell">
            <strong>{project.name}</strong>
            <small>{project.code}</small>
          </span>
        ),
      },
      {
        key: "status",
        header: "Status",
        minWidth: 110,
        sortValue: (project) => (project.active ? 0 : 1),
        cell: (project) => (
          <Chip status={project.active ? "active" : "inactive"}>
            {project.active ? t("Active") : t("Archived")}
          </Chip>
        ),
      },
    ],
    [t],
  );

  return (
    <section className="panel data-panel time-project-settings">
      <div className="data-panel-heading">
        <div>
          <h2>
            <BriefcaseBusiness size={18} /> {t("Time projects")}
          </h2>
          <span>
            {t(
              "Projects available for time tracking. Archived projects stay in historical entries.",
            )}
          </span>
        </div>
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
      </div>
      {localMessage && (
        <p
          className={`settings-toast inline-toast${localMessage.kind === "error" ? " settings-toast-error" : ""}`}
          role={localMessage.kind === "error" ? "alert" : "status"}
        >
          {localMessage.text}
        </p>
      )}
      <form className="time-project-create" onSubmit={create}>
        <input
          name="name"
          placeholder={t("Project name")}
          aria-label={t("Project name")}
          // The same limits as the server, so the browser names the field.
          minLength={2}
          maxLength={120}
          required
        />
        <input
          name="code"
          placeholder={t("Code")}
          aria-label={t("Code")}
          // 2–20 letters, digits, "-" or "_", starting with a letter or
          // digit; the server stores it in upper case.
          pattern="[A-Za-z0-9][A-Za-z0-9_\-]{1,19}"
          title={t("2–20 letters, digits, - or _")}
          minLength={2}
          maxLength={20}
          required
        />
        <Button variant="primary" disabled={busy}>
          <Plus size={15} /> {t("Add project")}
        </Button>
      </form>
      <DataTable
        className="time-project-table"
        rows={visibleProjects}
        sizeRows={projects}
        rowKey={(project) => project.id}
        columns={columns}
        ariaLabel={t("Time projects")}
        page={page}
        onPageChange={setPage}
        rowClassName={(project) =>
          [
            project.active ? "" : "time-project-archived",
            updating.includes(project.id) ? "data-table-row-busy" : "",
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        rowActions={(project) => [
          {
            icon: project.active ? Archive : RotateCcw,
            label: `${project.active ? t("Archive") : t("Activate")} ${project.code}`,
            disabled: updating.includes(project.id),
            onClick: () => void setActive(project),
          },
        ]}
        empty={{
          icon: projects.length ? Search : BriefcaseBusiness,
          text: projects.length
            ? t("No matching projects.")
            : t("No time projects yet."),
        }}
      />
    </section>
  );
}
