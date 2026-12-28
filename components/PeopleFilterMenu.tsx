"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronRight, Search, X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { formatManualDate } from "@/modules/people/dates";
import {
  parsePeriod,
  type PeopleFilterGroup,
  type PeopleFilterKey,
  type PeopleFilters,
} from "@/modules/people/filters";

const filterLabels: Record<PeopleFilterKey, string> = {
  position: "Position",
  department: "Department",
  division: "Division",
  team: "Team",
  workMode: "Work mode",
  level: "Level",
  tenure: "Time at company",
  includeTechnology: "Technologies to include",
  excludeTechnology: "Technologies to exclude",
  dismissalDate: "Dismissal date",
};
const valueLabels: Record<string, string> = {
  office: "In office",
  remote: "Remote",
  "under-1": "Under 1 year",
  "1-3": "1–3 years",
  "3-5": "3–5 years",
  "5-plus": "5+ years",
};
// Longer lists get a search field, as in the asset filter menu.
const searchableFrom = 8;

function valueLabel(
  key: PeopleFilterKey,
  value: string,
  t: (key: string) => string,
) {
  if (key === "dismissalDate") {
    const { from, to } = parsePeriod(value);
    if (from && to)
      return `${formatManualDate(from)} – ${formatManualDate(to)}`;
    return from
      ? `${t("From")} ${formatManualDate(from)}`
      : `${t("To")} ${formatManualDate(to)}`;
  }
  return key === "workMode" || key === "tenure" ? t(valueLabels[value]) : value;
}

/** Filter categories on the left; one value is picked on the right. */
export function PeopleFilterMenu({
  groups,
  filters,
  initialKey = null,
  onChange,
  onClose,
}: {
  groups: PeopleFilterGroup[];
  filters: PeopleFilters;
  /** Category to show on open, e.g. when a filter chip is clicked. */
  initialKey?: PeopleFilterKey | null;
  onChange: (filters: PeopleFilters) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const valuesId = useId();
  const [activeKey, setActiveKey] = useState<PeopleFilterKey | null>(
    initialKey,
  );
  const [search, setSearch] = useState("");
  const valuesRef = useRef<HTMLElement>(null);
  // Set when a category is opened from the keyboard (or a chip): the values
  // come after all categories in tab order, so focus moves there directly.
  const focusValues = useRef(initialKey !== null);
  useEffect(() => {
    if (!focusValues.current) return;
    focusValues.current = false;
    valuesRef.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, [activeKey]);
  const active = groups.find((group) => group.key === activeKey) ?? null;
  const needle = search.trim().toLowerCase();
  const options =
    active?.options.filter((value) =>
      valueLabel(active.key, value, t).toLowerCase().includes(needle),
    ) ?? [];

  function open(key: PeopleFilterKey, fromKeyboard = false) {
    focusValues.current = fromKeyboard;
    if (key === activeKey) {
      if (fromKeyboard)
        valuesRef.current?.querySelector<HTMLElement>("input, button")?.focus();
      return;
    }
    setActiveKey(key);
    setSearch("");
  }

  function select(key: PeopleFilterKey, value: string) {
    const next = { ...filters };
    if (next[key] === value) delete next[key];
    else next[key] = value;
    onChange(next);
    onClose();
  }

  return (
    <div className="asset-filter-menu">
      <ul className="dropdown-panel asset-filter-groups">
        {groups.map((group) => (
          <li key={group.key}>
            <button
              type="button"
              aria-expanded={activeKey === group.key}
              aria-controls={activeKey === group.key ? valuesId : undefined}
              className={activeKey === group.key ? "active" : ""}
              onMouseEnter={() => open(group.key)}
              // detail is 0 for Enter/Space, so focus follows to the values.
              onClick={(event) => open(group.key, event.detail === 0)}
            >
              <span>{t(filterLabels[group.key])}</span>
              {filters[group.key] && <span className="filter-count">1</span>}
              <ChevronRight size={16} />
            </button>
          </li>
        ))}
        {Object.keys(filters).length > 0 && (
          <li>
            <button
              type="button"
              className="dropdown-reset"
              onClick={() => onChange({})}
            >
              {t("Reset filters")}
            </button>
          </li>
        )}
      </ul>
      {active?.key === "dismissalDate" && (
        <section
          id={valuesId}
          ref={valuesRef}
          className="dropdown-panel people-filter-period"
          aria-label={t(filterLabels[active.key])}
        >
          <PeriodForm
            value={filters.dismissalDate ?? ""}
            onApply={(value) => {
              onChange({ ...filters, dismissalDate: value });
              onClose();
            }}
          />
        </section>
      )}
      {active && active.key !== "dismissalDate" && (
        <section
          id={valuesId}
          ref={valuesRef}
          className="dropdown-panel asset-filter-values people-filter-values"
          aria-label={t(filterLabels[active.key])}
        >
          {active.options.length >= searchableFrom && (
            <label className="asset-filter-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("Search")}
                aria-label={t("Search")}
              />
            </label>
          )}
          {options.length ? (
            <ul className="asset-filter-list">
              {options.map((value) => {
                const selected = filters[active.key] === value;
                return (
                  <li key={value} className="asset-filter-option">
                    <button
                      type="button"
                      aria-pressed={selected}
                      className="people-filter-value"
                      onClick={() => select(active.key, value)}
                    >
                      <span>{valueLabel(active.key, value, t)}</span>
                      {selected && <Check size={15} aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState>{t("No values")}</EmptyState>
          )}
        </section>
      )}
    </div>
  );
}

/** "From" and "to" dates of a period; one of them is enough. */
function PeriodForm({
  value,
  onApply,
}: {
  value: string;
  onApply: (value: string) => void;
}) {
  const { t } = useI18n();
  const initial = parsePeriod(value);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // Read the fields: they validate on Enter before state catches up.
        const data = new FormData(event.currentTarget);
        const next = `${data.get("periodFrom")}..${data.get("periodTo")}`;
        if (next !== "..") onApply(next);
      }}
    >
      <DateField
        name="periodFrom"
        label={t("From")}
        value={initial.from}
        max={to || undefined}
        onValueChange={setFrom}
      />
      <DateField
        name="periodTo"
        label={t("To")}
        value={initial.to}
        min={from || undefined}
        onValueChange={setTo}
      />
      <Button type="submit" variant="primary" disabled={!from && !to}>
        {t("Apply")}
      </Button>
    </form>
  );
}

/** Applied filters, shown next to the "Add filter" button. */
export function PeopleActiveFilters({
  filters,
  onChange,
  onEdit,
}: {
  filters: PeopleFilters;
  onChange: (filters: PeopleFilters) => void;
  /** Opens the menu on this filter's category. */
  onEdit: (key: PeopleFilterKey) => void;
}) {
  const { t } = useI18n();
  const entries = Object.entries(filters) as [PeopleFilterKey, string][];
  if (!entries.length) return null;
  return (
    <ul className="people-active-filters">
      {entries.map(([key, value]) => (
        <li className="asset-active-filter" key={key}>
          <button
            type="button"
            className="asset-active-filter-body"
            onClick={() => onEdit(key)}
          >
            <span className="asset-active-filter-name">
              {t(filterLabels[key])}
            </span>
            <span className="asset-active-filter-operator">{t("is")}</span>
            <span className="asset-active-filter-values">
              {valueLabel(key, value, t)}
            </span>
          </button>
          <button
            type="button"
            className="asset-active-filter-remove"
            aria-label={`${t("Remove filter")} ${t(filterLabels[key])}`}
            onClick={() => {
              const next = { ...filters };
              delete next[key];
              onChange(next);
            }}
          >
            <X size={15} />
          </button>
        </li>
      ))}
    </ul>
  );
}
