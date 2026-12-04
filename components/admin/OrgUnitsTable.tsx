"use client";

import { useMemo, useState } from "react";
import { Check, Save, Search } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DataTable } from "@/components/ui/DataTable/DataTable";
import type { DataTableColumn } from "@/components/ui/DataTable/types";
import type { OrgUnitDto, ReportingPersonDto } from "@/modules/admin/types";
import { Button } from "@/components/ui/Button/Button";

// Select and input values; "" means none.
type UnitDraft = {
  name: string;
  parentId: string;
  leadEmployeeId: string;
  active: boolean;
};

// From the top of the structure down.
const typeOrder = ["company", "division", "department", "team"];

function parentTypeOf(unit: OrgUnitDto) {
  return unit.type === "department"
    ? "division"
    : unit.type === "team"
      ? "department"
      : null;
}

/**
 * Organization units: one row per unit with its name, parent, lead and
 * whether it is active. Changes stay local until the row's Save action sends
 * them, so changed rows are marked and only they can be saved. Search and
 * sorting use the saved values, so a row being edited stays in place.
 */
export function OrgUnitsTable({
  units,
  people,
  onSaved,
  onMessage,
  onAdd,
}: {
  units: OrgUnitDto[];
  people: ReportingPersonDto[];
  onSaved: (unit: OrgUnitDto) => void;
  onMessage: (message: string, kind?: "success" | "error") => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<Record<number, UnitDraft>>({});
  const [busy, setBusy] = useState<number[]>([]);
  // The last save error of each row, shown in the row until it changes.
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const unitName = (id: number | null) =>
    units.find((unit) => unit.id === id)?.name ?? "";
  const leadName = (id: number | null) => {
    const lead = people.find((person) => person.id === id);
    return lead ? `${lead.firstName} ${lead.lastName}` : "";
  };
  const draftOf = (unit: OrgUnitDto) => drafts[unit.id] ?? savedDraft(unit);
  const isUnsaved = (unit: OrgUnitDto) => {
    const draft = drafts[unit.id];
    return draft !== undefined && !sameDraft(draft, savedDraft(unit));
  };

  function setRowError(unit: OrgUnitDto, error: string | null) {
    setErrors((current) => {
      const next = { ...current };
      if (error) next[unit.id] = error;
      else delete next[unit.id];
      return next;
    });
  }

  // The message names the unit, so it is clear which row failed.
  function fail(unit: OrgUnitDto, error: string) {
    setRowError(unit, error);
    onMessage(`${unit.name}: ${error}`, "error");
  }

  function update(unit: OrgUnitDto, change: Partial<UnitDraft>) {
    setRowError(unit, null);
    setDrafts((current) => ({
      ...current,
      [unit.id]: { ...(current[unit.id] ?? savedDraft(unit)), ...change },
    }));
  }

  async function save(unit: OrgUnitDto) {
    const draft = draftOf(unit);
    const parentType = parentTypeOf(unit);
    if (!draft.name.trim()) {
      fail(unit, t("Enter a unit name."));
      return;
    }
    // A unit that is inside a parent must stay inside one.
    if (parentType && unit.parentId !== null && !draft.parentId) {
      fail(unit, t("Choose a parent unit."));
      return;
    }
    setBusy((ids) => [...ids, unit.id]);
    let response: Response;
    let result: { unit?: OrgUnitDto; error?: string } = {};
    try {
      response = await fetch(`/api/admin/org-units/${unit.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: draft.name.trim(),
          // Only a changed parent is sent: the server accepts only active
          // parents, and an unchanged inactive one must not block the save.
          // Companies and divisions have no parent.
          ...(parentType && draft.parentId !== savedDraft(unit).parentId
            ? { parentId: draft.parentId }
            : {}),
          leadEmployeeId: draft.leadEmployeeId,
          active: draft.active,
        }),
      });
      // An empty or non-JSON reply becomes the generic error below.
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      fail(unit, t("Could not save unit."));
      return;
    } finally {
      setBusy((ids) => ids.filter((id) => id !== unit.id));
    }
    if (response.ok && result.unit) {
      const saved = result.unit;
      // Keep a draft that changed while the request was running.
      setDrafts((current) => {
        if (!current[unit.id] || !sameDraft(current[unit.id], draft))
          return current;
        const next = { ...current };
        delete next[unit.id];
        return next;
      });
      setRowError(unit, null);
      onSaved(saved);
      onMessage(t("Organization unit updated."));
    } else {
      fail(unit, t(result.error ?? "Could not save unit."));
    }
  }

  const visibleUnits = useMemo(() => {
    const term = query.toLocaleLowerCase().trim();
    if (!term) return units;
    return units.filter((unit) => {
      const parent = units.find((item) => item.id === unit.parentId);
      const lead = people.find((person) => person.id === unit.leadEmployeeId);
      return [
        unit.name,
        t(unit.type),
        parent?.name ?? "",
        lead ? `${lead.firstName} ${lead.lastName}` : "",
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [units, people, query, t]);

  // Rebuilt only when rows, drafts or row states change, not on each
  // keystroke in the search.
  const columns = useMemo<DataTableColumn<OrgUnitDto>[]>(
    () => [
      {
        key: "type",
        header: "Type",
        minWidth: 130,
        sortValue: (unit) => typeOrder.indexOf(unit.type),
        cell: (unit) => (
          <span className="org-unit-type-cell">
            <span className="org-unit-type">{t(unit.type)}</span>
            {isUnsaved(unit) && (
              <em className="reporting-unsaved-note">{t("Unsaved changes")}</em>
            )}
          </span>
        ),
      },
      {
        key: "name",
        header: "Name",
        minWidth: 150,
        grow: 1.3,
        truncate: true,
        sortValue: (unit) => unit.name,
        cell: (unit) => (
          <label className="reporting-field" data-label={t("Name")}>
            <input
              value={draftOf(unit).name}
              disabled={busy.includes(unit.id)}
              aria-label={`${t("Name")} · ${unit.name}`}
              onChange={(event) => update(unit, { name: event.target.value })}
            />
          </label>
        ),
      },
      {
        key: "parent",
        header: "Parent",
        minWidth: 130,
        grow: 1,
        truncate: true,
        sortValue: (unit) => unitName(unit.parentId),
        cell: (unit) => {
          const draft = draftOf(unit);
          const parentType = parentTypeOf(unit);
          // Only active units can be parents; the current one stays listed.
          const options = units.filter(
            (item) =>
              item.id !== unit.id &&
              item.type === parentType &&
              (item.active || String(item.id) === draft.parentId),
          );
          return (
            <label className="reporting-field" data-label={t("Parent")}>
              <select
                value={draft.parentId}
                disabled={!parentType || busy.includes(unit.id)}
                aria-label={`${t("Parent")} · ${unit.name}`}
                onChange={(event) =>
                  update(unit, { parentId: event.target.value })
                }
              >
                <option value="">{t("No parent")}</option>
                {options.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          );
        },
      },
      {
        key: "lead",
        header: "Lead",
        minWidth: 130,
        grow: 1,
        truncate: true,
        sortValue: (unit) => leadName(unit.leadEmployeeId),
        cell: (unit) => (
          <label className="reporting-field" data-label={t("Lead")}>
            <select
              value={draftOf(unit).leadEmployeeId}
              disabled={busy.includes(unit.id)}
              aria-label={`${t("Lead")} · ${unit.name}`}
              onChange={(event) =>
                update(unit, { leadEmployeeId: event.target.value })
              }
            >
              <option value="">{t("No lead")}</option>
              {/* A lead who is no longer listed stays visible and kept. */}
              {unit.leadEmployeeId !== null &&
                !people.some((person) => person.id === unit.leadEmployeeId) && (
                  <option value={unit.leadEmployeeId}>
                    {t("Former lead")}
                  </option>
                )}
              {people.map((person) => (
                <option value={person.id} key={person.id}>
                  {person.firstName} {person.lastName}
                </option>
              ))}
            </select>
          </label>
        ),
      },
      {
        key: "active",
        header: "Active",
        minWidth: 90,
        align: "center",
        sortValue: (unit) => (unit.active ? 1 : 0),
        cell: (unit) => (
          <label className="compact-switch org-unit-active">
            <input
              type="checkbox"
              checked={draftOf(unit).active}
              disabled={busy.includes(unit.id)}
              aria-label={`${t("Active")} · ${unit.name}`}
              onChange={(event) =>
                update(unit, { active: event.target.checked })
              }
            />
            <span className="compact-switch-box" aria-hidden="true">
              <Check size={12} />
            </span>
            <span className="org-unit-active-label">{t("Active")}</span>
          </label>
        ),
      },
    ],
    // The helpers read only units, people, drafts, busy, errors and t.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [units, people, drafts, busy, errors, t],
  );

  return (
    <section className="panel data-panel">
      <div className="data-panel-heading">
        <div>
          <h2>{t("Organization units")}</h2>
          <span>{t("Company, divisions, departments and teams")}</span>
        </div>
        <div className="org-units-heading-actions">
          <label className="admin-table-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder={t("Search units or leads")}
              aria-label={t("Search units or leads")}
            />
          </label>
          <Button variant="primary" onClick={onAdd}>
            <span aria-hidden="true">＋</span> {t("Add unit")}
          </Button>
        </div>
      </div>
      <DataTable
        className="org-units-table"
        rows={visibleUnits}
        sizeRows={units}
        rowKey={(unit) => unit.id}
        columns={columns}
        ariaLabel={t("Organization units")}
        page={page}
        onPageChange={setPage}
        rowClassName={(unit) =>
          [
            isUnsaved(unit) ? "reporting-row-unsaved" : "",
            busy.includes(unit.id) ? "data-table-row-busy" : "",
            unit.active ? "" : "org-unit-inactive",
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        rowActions={(unit) => [
          {
            icon: Save,
            label: `${t("Save")} ${unit.name}`,
            disabled: !isUnsaved(unit) || busy.includes(unit.id),
            onClick: () => void save(unit),
          },
        ]}
        // A save error runs under its row and describes it.
        rowDetails={(unit) =>
          errors[unit.id] ? (
            <em className="reporting-row-error">{errors[unit.id]}</em>
          ) : null
        }
        empty={{ icon: Search, text: t("No matching units.") }}
      />
    </section>
  );
}

// What the server has, as input values.
function savedDraft(unit: OrgUnitDto): UnitDraft {
  return {
    name: unit.name,
    parentId: unit.parentId == null ? "" : String(unit.parentId),
    leadEmployeeId:
      unit.leadEmployeeId == null ? "" : String(unit.leadEmployeeId),
    active: unit.active,
  };
}

function sameDraft(a: UnitDraft, b: UnitDraft) {
  return (
    a.name === b.name &&
    a.parentId === b.parentId &&
    a.leadEmployeeId === b.leadEmployeeId &&
    a.active === b.active
  );
}
