"use client";

import { FormEvent, type KeyboardEvent, useRef, useState } from "react";
import { Check, ListPlus, Plus, Save } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DataTable } from "@/components/ui/DataTable/DataTable";
import type { DataTableColumn } from "@/components/ui/DataTable/types";
import type { ReferenceValueDto } from "@/modules/admin/types";

const groups = [
  "technology",
  "level",
  "position",
  "legal_entity",
  "employment_type",
] as const;

type Kind = (typeof groups)[number];
type Message = (message: string, kind?: "success" | "error") => void;

const titles: Record<Kind, string> = {
  technology: "Technologies",
  level: "Levels",
  position: "Positions",
  legal_entity: "Legal entities",
  employment_type: "Employment types",
};

// Employment types have their own table and API.
function endpoint(kind: string, id?: number) {
  const base =
    kind === "employment_type"
      ? "/api/admin/employment-types"
      : "/api/admin/reference-values";
  return id === undefined ? base : `${base}/${id}`;
}

/**
 * Profile reference data: one card per catalogue with a form to add a value
 * and a table of its values. A value's label, order and active flag stay
 * local until the row's Save action sends them.
 */
export function ReferenceDataSettings({
  initialValues,
  onMessage,
}: {
  initialValues: ReferenceValueDto[];
  onMessage: Message;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState(initialValues);
  const [adding, setAdding] = useState<Kind | null>(null);

  async function create(event: FormEvent<HTMLFormElement>, kind: Kind) {
    event.preventDefault();
    const form = event.currentTarget;
    const label = String(new FormData(form).get("label") ?? "").trim();
    // "required" lets spaces through; the server would reject them.
    if (!label) {
      onMessage(t("Enter a value."), "error");
      return;
    }
    setAdding(kind);
    let response: Response;
    let result: { item?: ReferenceValueDto; error?: string } = {};
    try {
      response = await fetch(endpoint(kind), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, label, sortOrder: 100 }),
      });
      // An empty or non-JSON reply becomes the generic error below.
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      onMessage(t("Could not save reference value."), "error");
      return;
    } finally {
      setAdding(null);
    }
    if (response.ok && result.item) {
      const item = result.item;
      setValues((items) => [...items, item]);
      form.reset();
      onMessage(t("Reference value added."));
    } else
      onMessage(t(result.error ?? "Could not save reference value."), "error");
  }

  return (
    <div className="reference-data-grid">
      {groups.map((kind) => (
        <article className="panel reference-data-card" key={kind}>
          <header>
            <div>
              <h3>{t(titles[kind])}</h3>
              <p>{t("Managed values used in profiles and people filters.")}</p>
            </div>
          </header>
          <form
            className="reference-add-row"
            onSubmit={(event) => void create(event, kind)}
          >
            <input
              name="label"
              required
              maxLength={100}
              placeholder={t("New value")}
              aria-label={`${t("New value")} · ${t(titles[kind])}`}
            />
            <button
              className="button primary-button"
              disabled={adding === kind}
            >
              <Plus size={15} /> {t("Add")}
            </button>
          </form>
          <ReferenceValuesTable
            kind={kind}
            // Display order: order, then label, as profiles and filters use
            // it. A saved or new value moves to its place.
            values={values
              .filter((item) => item.kind === kind)
              .sort(
                (a, b) =>
                  a.sortOrder - b.sortOrder || a.label.localeCompare(b.label),
              )}
            onSaved={(saved) =>
              setValues((items) =>
                items.map((item) =>
                  item.kind === saved.kind && item.id === saved.id
                    ? saved
                    : item,
                ),
              )
            }
            onMessage={onMessage}
          />
        </article>
      ))}
    </div>
  );
}

// Input values of a row.
type ValueDraft = { label: string; sortOrder: string; active: boolean };

function savedDraft(item: ReferenceValueDto): ValueDraft {
  return {
    label: item.label,
    sortOrder: String(item.sortOrder),
    active: item.active,
  };
}

function sameDraft(a: ValueDraft, b: ValueDraft) {
  return (
    a.label === b.label && a.sortOrder === b.sortOrder && a.active === b.active
  );
}

/**
 * The values of one catalogue, in their display order. Changed rows are
 * marked and only they can be saved; a row's controls lock while it saves
 * and its error runs under it.
 */
function ReferenceValuesTable({
  kind,
  values,
  onSaved,
  onMessage,
}: {
  kind: Kind;
  values: ReferenceValueDto[];
  onSaved: (item: ReferenceValueDto) => void;
  onMessage: Message;
}) {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<Record<number, ValueDraft>>({});
  const [busy, setBusy] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<number, string>>({});
  // Blocks a second Save before the disabled state renders.
  const inFlight = useRef(new Set<number>());

  const draftOf = (item: ReferenceValueDto) =>
    drafts[item.id] ?? savedDraft(item);
  const isUnsaved = (item: ReferenceValueDto) => {
    const draft = drafts[item.id];
    return draft !== undefined && !sameDraft(draft, savedDraft(item));
  };

  function setRowError(item: ReferenceValueDto, error: string | null) {
    setErrors((current) => {
      const next = { ...current };
      if (error) next[item.id] = error;
      else delete next[item.id];
      return next;
    });
  }

  // The message names the value, so it is clear which row failed.
  function fail(item: ReferenceValueDto, error: string) {
    setRowError(item, error);
    onMessage(`${item.label}: ${error}`, "error");
  }

  function update(item: ReferenceValueDto, change: Partial<ValueDraft>) {
    setRowError(item, null);
    setDrafts((current) => ({
      ...current,
      [item.id]: { ...(current[item.id] ?? savedDraft(item)), ...change },
    }));
  }

  async function save(item: ReferenceValueDto) {
    if (inFlight.current.has(item.id)) return;
    const draft = draftOf(item);
    const label = draft.label.trim();
    const sortOrder = Number(draft.sortOrder);
    if (!label) {
      fail(item, t("Enter a value."));
      return;
    }
    // The same limits as the server.
    if (
      draft.sortOrder.trim() === "" ||
      !Number.isInteger(sortOrder) ||
      sortOrder < 0 ||
      sortOrder > 10000
    ) {
      fail(item, t("Order must be a whole number from 0 to 10000."));
      return;
    }
    inFlight.current.add(item.id);
    setBusy((ids) => [...ids, item.id]);
    let response: Response;
    let result: { item?: ReferenceValueDto; error?: string } = {};
    try {
      response = await fetch(endpoint(kind, item.id), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label, sortOrder, active: draft.active }),
      });
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      fail(item, t("Could not save reference value."));
      return;
    } finally {
      inFlight.current.delete(item.id);
      setBusy((ids) => ids.filter((id) => id !== item.id));
    }
    if (response.ok && result.item) {
      const saved = result.item;
      // Keep a draft that changed while the request was running.
      setDrafts((current) => {
        if (!current[item.id] || !sameDraft(current[item.id], draft))
          return current;
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      setRowError(item, null);
      onSaved(saved);
      onMessage(t("Reference value saved."));
    } else fail(item, t(result.error ?? "Could not save reference value."));
  }

  // Enter in a changed row saves it, as the old per-row forms did.
  function saveOnEnter(
    event: KeyboardEvent<HTMLInputElement>,
    item: ReferenceValueDto,
  ) {
    if (event.key === "Enter" && isUnsaved(item)) {
      event.preventDefault();
      void save(item);
    }
  }

  // Cheap to build; drafts change on every keystroke anyway.
  const columns: DataTableColumn<ReferenceValueDto>[] = [
    {
      key: "label",
      header: "Value",
      minWidth: 100,
      grow: 1,
      truncate: true,
      sortValue: (item) => item.label,
      cell: (item) => (
        <span className="reference-value-cell">
          <input
            className="reference-value-input"
            value={draftOf(item).label}
            maxLength={100}
            disabled={busy.includes(item.id)}
            aria-label={`${t("Value")} · ${item.label}`}
            onChange={(event) => update(item, { label: event.target.value })}
            onKeyDown={(event) => saveOnEnter(event, item)}
          />
          {isUnsaved(item) && (
            <em className="reporting-unsaved-note">{t("Unsaved changes")}</em>
          )}
        </span>
      ),
    },
    {
      key: "order",
      header: "Order",
      minWidth: 76,
      // The number input does not widen the column.
      truncate: true,
      sortValue: (item) => item.sortOrder,
      cell: (item) => (
        <input
          className="reference-value-input"
          type="number"
          min={0}
          max={10000}
          step={1}
          value={draftOf(item).sortOrder}
          disabled={busy.includes(item.id)}
          aria-label={`${t("Order")} · ${item.label}`}
          onChange={(event) => update(item, { sortOrder: event.target.value })}
          onKeyDown={(event) => saveOnEnter(event, item)}
        />
      ),
    },
    {
      key: "active",
      header: "Active",
      minWidth: 76,
      align: "center",
      sortValue: (item) => (item.active ? 1 : 0),
      cell: (item) => (
        <label className="compact-switch">
          <input
            type="checkbox"
            checked={draftOf(item).active}
            disabled={busy.includes(item.id)}
            aria-label={`${t("Active")} · ${item.label}`}
            onChange={(event) => update(item, { active: event.target.checked })}
          />
          <span className="compact-switch-box" aria-hidden="true">
            <Check size={12} />
          </span>
        </label>
      ),
    },
  ];

  return (
    <DataTable
      className="reference-values-table"
      rows={values}
      rowKey={(item) => item.id}
      columns={columns}
      ariaLabel={t(titles[kind])}
      // Catalogues are short; all values on one page, so a new one is
      // always in view.
      pageSize={false}
      rowClassName={(item) =>
        [
          isUnsaved(item) ? "reporting-row-unsaved" : "",
          busy.includes(item.id) ? "data-table-row-busy" : "",
          item.active ? "" : "reference-value-inactive",
        ]
          .filter(Boolean)
          .join(" ") || undefined
      }
      rowActions={(item) => [
        {
          icon: Save,
          label: `${t("Save")} ${item.label}`,
          disabled: !isUnsaved(item) || busy.includes(item.id),
          onClick: () => void save(item),
        },
      ]}
      // A save error runs under its row and describes it.
      rowDetails={(item) =>
        errors[item.id] ? (
          <em className="reporting-row-error">{errors[item.id]}</em>
        ) : null
      }
      empty={{ icon: ListPlus, text: t("No values yet.") }}
    />
  );
}
