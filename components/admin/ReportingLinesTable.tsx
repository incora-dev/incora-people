"use client";

import { useMemo, useState } from "react";
import { Save, Search } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DataTable } from "@/components/ui/DataTable/DataTable";
import type { DataTableColumn } from "@/components/ui/DataTable/types";
import type { OrgUnitDto, ReportingPersonDto } from "@/modules/admin/types";
import { Avatar } from "@/components/ui/Avatar/Avatar";

// Unit ids as select values; "" means none.
type Placement = {
  managerId: string;
  divisionUnitId: string;
  departmentUnitId: string;
  teamUnitId: string;
};

/**
 * Reporting lines & placement: one row per employee with a manager and the
 * division, department and team. Changes stay local until the row's Save
 * action sends them, so changed rows are marked and only they can be saved.
 * The unit selects follow the same rules as OrgPlacementFields.
 */
export function ReportingLinesTable({
  people,
  units,
  onSaved,
  onMessage,
}: {
  people: ReportingPersonDto[];
  units: OrgUnitDto[];
  onSaved: (person: ReportingPersonDto) => void;
  onMessage: (message: string, kind?: "success" | "error") => void;
}) {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<Record<number, Placement>>({});
  const [busy, setBusy] = useState<number[]>([]);
  // The last save error of each row, shown in the row until it changes.
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const unitName = (id: string) =>
    units.find((unit) => String(unit.id) === id)?.name ?? "";
  const personName = (person: ReportingPersonDto) =>
    `${person.firstName} ${person.lastName}`;
  const managerName = (id: string) => {
    const manager = people.find((person) => String(person.id) === id);
    return manager ? personName(manager) : "";
  };
  const placementOf = (person: ReportingPersonDto) =>
    drafts[person.id] ?? savedPlacement(person, units);
  const isUnsaved = (person: ReportingPersonDto) => {
    const draft = drafts[person.id];
    return (
      draft !== undefined &&
      !samePlacement(draft, savedPlacement(person, units))
    );
  };

  function setRowError(person: ReportingPersonDto, error: string | null) {
    setErrors((current) => {
      const next = { ...current };
      if (error) next[person.id] = error;
      else delete next[person.id];
      return next;
    });
  }

  // The message names the person, so it is clear which row failed.
  function fail(person: ReportingPersonDto, error: string) {
    setRowError(person, error);
    onMessage(`${personName(person)}: ${error}`, "error");
  }

  function update(person: ReportingPersonDto, change: Partial<Placement>) {
    setRowError(person, null);
    setDrafts((current) => ({
      ...current,
      [person.id]: {
        ...(current[person.id] ?? savedPlacement(person, units)),
        ...change,
      },
    }));
  }

  // A department or team that belongs elsewhere is cleared, as in the
  // employee form.
  function changeDivision(person: ReportingPersonDto, divisionUnitId: string) {
    const placement = placementOf(person);
    const department = units.find(
      (unit) => String(unit.id) === placement.departmentUnitId,
    );
    const clear =
      department?.parentId != null &&
      String(department.parentId) !== divisionUnitId;
    update(person, {
      divisionUnitId,
      ...(clear ? { departmentUnitId: "", teamUnitId: "" } : {}),
    });
  }

  function changeDepartment(
    person: ReportingPersonDto,
    departmentUnitId: string,
  ) {
    const placement = placementOf(person);
    const team = units.find((unit) => String(unit.id) === placement.teamUnitId);
    const clear =
      team?.parentId != null && String(team.parentId) !== departmentUnitId;
    update(person, {
      departmentUnitId,
      ...(clear ? { teamUnitId: "" } : {}),
    });
  }

  async function save(person: ReportingPersonDto) {
    const placement = placementOf(person);
    if (!placement.divisionUnitId || !placement.departmentUnitId) {
      fail(person, t("Select a division and a department."));
      return;
    }
    const saved = savedPlacement(person, units);
    // Names follow the selected units. A value that is not a unit is kept
    // only while its select is untouched.
    const label = (
      key: "divisionUnitId" | "departmentUnitId" | "teamUnitId",
      original: string,
    ) =>
      unitName(placement[key]) ||
      (placement[key] === saved[key] ? original : "");
    setBusy((ids) => [...ids, person.id]);
    let response: Response;
    let result: { employee?: ReportingPersonDto; error?: string } = {};
    try {
      response = await fetch(`/api/admin/reporting/${person.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          managerId: placement.managerId,
          division: label("divisionUnitId", person.division),
          department: label("departmentUnitId", person.department),
          team: label("teamUnitId", person.team ?? ""),
          divisionUnitId: placement.divisionUnitId,
          departmentUnitId: placement.departmentUnitId,
          teamUnitId: placement.teamUnitId,
        }),
      });
      // An empty or non-JSON reply becomes the generic error below.
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      fail(person, t("Could not update reporting."));
      return;
    } finally {
      setBusy((ids) => ids.filter((id) => id !== person.id));
    }
    if (response.ok && result.employee) {
      const employee = result.employee;
      // Keep a draft that changed while the request was running.
      setDrafts((current) => {
        if (
          !current[person.id] ||
          !samePlacement(current[person.id], placement)
        )
          return current;
        const next = { ...current };
        delete next[person.id];
        return next;
      });
      setRowError(person, null);
      onSaved(employee);
      onMessage(t("Reporting line updated."));
    } else {
      fail(person, t(result.error ?? "Could not update reporting."));
    }
  }

  // Search and sorting use the saved values, so a row being edited does not
  // leave the results or move to another page before it is saved.
  const visiblePeople = useMemo(() => {
    const term = query.toLocaleLowerCase().trim();
    if (!term) return people;
    return people.filter((person) => {
      const manager = people.find((item) => item.id === person.managerId);
      return [
        personName(person),
        person.jobTitle,
        manager ? personName(manager) : "",
        person.division,
        person.department,
        person.team ?? "",
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term);
    });
  }, [people, query]);

  // Rebuilt only when rows, units or drafts change, not on each keystroke
  // in the search.
  const columns = useMemo<DataTableColumn<ReportingPersonDto>[]>(
    () => [
      {
        key: "person",
        header: "Employee",
        minWidth: 160,
        grow: 1.3,
        truncate: true,
        sortValue: personName,
        cell: (person) => (
          <span className="employee-person-cell">
            <Avatar
              size="sm"
              firstName={person.firstName}
              lastName={person.lastName}
            />
            <span>
              <strong>{personName(person)}</strong>
              <small>{person.jobTitle}</small>
              {isUnsaved(person) && (
                <em className="reporting-unsaved-note">
                  {t("Unsaved changes")}
                </em>
              )}
              {errors[person.id] && (
                <em className="reporting-row-error">{errors[person.id]}</em>
              )}
            </span>
          </span>
        ),
      },
      {
        key: "manager",
        header: "Manager",
        minWidth: 110,
        grow: 1,
        truncate: true,
        sortValue: (person) => managerName(String(person.managerId ?? "")),
        cell: (person) => (
          <label className="reporting-field" data-label={t("Manager")}>
            <select
              value={placementOf(person).managerId}
              disabled={busy.includes(person.id)}
              aria-label={`${t("Manager")} · ${personName(person)}`}
              onChange={(event) =>
                update(person, { managerId: event.target.value })
              }
            >
              <option value="">{t("No manager")}</option>
              {people
                .filter((item) => item.id !== person.id)
                .map((item) => (
                  <option value={item.id} key={item.id}>
                    {personName(item)}
                  </option>
                ))}
            </select>
          </label>
        ),
      },
      {
        key: "division",
        header: "Division",
        minWidth: 110,
        grow: 1,
        truncate: true,
        sortValue: (person) => person.division,
        cell: (person) => {
          const placement = placementOf(person);
          const options = units.filter(
            (unit) =>
              unit.type === "division" &&
              (unit.active || String(unit.id) === placement.divisionUnitId),
          );
          return (
            <label className="reporting-field" data-label={t("Division")}>
              <select
                value={placement.divisionUnitId}
                disabled={busy.includes(person.id)}
                aria-label={`${t("Division")} · ${personName(person)}`}
                onChange={(event) => changeDivision(person, event.target.value)}
              >
                <option value="" disabled>
                  {t("Select value")}
                </option>
                {options.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </label>
          );
        },
      },
      {
        key: "department",
        header: "Department",
        minWidth: 110,
        grow: 1,
        truncate: true,
        sortValue: (person) => person.department,
        cell: (person) => {
          const placement = placementOf(person);
          const division = units.find(
            (unit) => String(unit.id) === placement.divisionUnitId,
          );
          const options = units.filter(
            (unit) =>
              unit.type === "department" &&
              (unit.active || String(unit.id) === placement.departmentUnitId) &&
              (!division ||
                unit.parentId === null ||
                unit.parentId === division.id),
          );
          return (
            <label className="reporting-field" data-label={t("Department")}>
              <select
                value={placement.departmentUnitId}
                disabled={busy.includes(person.id)}
                aria-label={`${t("Department")} · ${personName(person)}`}
                onChange={(event) =>
                  changeDepartment(person, event.target.value)
                }
              >
                <option value="" disabled>
                  {t("Select value")}
                </option>
                {options.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </label>
          );
        },
      },
      {
        key: "team",
        header: "Team",
        minWidth: 110,
        grow: 1,
        truncate: true,
        sortValue: (person) => person.team ?? "",
        cell: (person) => {
          const placement = placementOf(person);
          const department = units.find(
            (unit) => String(unit.id) === placement.departmentUnitId,
          );
          const options = units.filter(
            (unit) =>
              unit.type === "team" &&
              (unit.active || String(unit.id) === placement.teamUnitId) &&
              (!department ||
                unit.parentId === null ||
                unit.parentId === department.id),
          );
          return (
            <label className="reporting-field" data-label={t("Team")}>
              <select
                value={placement.teamUnitId}
                disabled={busy.includes(person.id)}
                aria-label={`${t("Team")} · ${personName(person)}`}
                onChange={(event) =>
                  update(person, { teamUnitId: event.target.value })
                }
              >
                <option value="">{t("No team")}</option>
                {options.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </label>
          );
        },
      },
    ],
    // The helpers read only people, units, drafts, busy, errors and t.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [people, units, drafts, busy, errors, t],
  );

  return (
    <section className="panel data-panel">
      <div className="data-panel-heading">
        <div>
          <h2>{t("Reporting lines & placement")}</h2>
          <span>{t("Changes reach the org chart when a row is saved")}</span>
        </div>
        <label className="admin-table-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder={t("Search people or units")}
            aria-label={t("Search people or units")}
          />
        </label>
      </div>
      <DataTable
        className="reporting-table"
        rows={visiblePeople}
        sizeRows={people}
        rowKey={(person) => person.id}
        columns={columns}
        ariaLabel={t("Reporting lines & placement")}
        page={page}
        onPageChange={setPage}
        rowClassName={(person) =>
          [
            isUnsaved(person) ? "reporting-row-unsaved" : "",
            busy.includes(person.id) ? "data-table-row-busy" : "",
          ]
            .filter(Boolean)
            .join(" ") || undefined
        }
        rowActions={(person) => [
          {
            icon: Save,
            label: `${t("Save")} ${personName(person)}`,
            disabled: !isUnsaved(person) || busy.includes(person.id),
            onClick: () => void save(person),
          },
        ]}
        empty={{ icon: Search, text: t("No matching people.") }}
      />
    </section>
  );
}

// What the server has, as select values. Older records may only carry the
// unit names, so a missing id falls back to the unit with that name.
function savedPlacement(
  person: ReportingPersonDto,
  units: OrgUnitDto[],
): Placement {
  const byName = (type: string, name: string | null) =>
    units.find((unit) => unit.type === type && unit.name === name)?.id;
  return {
    managerId: person.managerId == null ? "" : String(person.managerId),
    divisionUnitId: String(
      person.divisionUnitId ?? byName("division", person.division) ?? "",
    ),
    departmentUnitId: String(
      person.departmentUnitId ?? byName("department", person.department) ?? "",
    ),
    teamUnitId: String(person.teamUnitId ?? byName("team", person.team) ?? ""),
  };
}

function samePlacement(a: Placement, b: Placement) {
  return (
    a.managerId === b.managerId &&
    a.divisionUnitId === b.divisionUnitId &&
    a.departmentUnitId === b.departmentUnitId &&
    a.teamUnitId === b.teamUnitId
  );
}
