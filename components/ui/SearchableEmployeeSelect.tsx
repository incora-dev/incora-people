"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import type { MultiSelectOption } from "@/components/ui/SearchableMultiSelect";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";

export type EmployeeSelectOption = {
  id: number;
  firstName: string;
  lastName: string;
  jobTitle?: string;
};

/** Employees as options of the generic SearchableMultiSelect. */
export function employeeMultiSelectOptions(
  people: EmployeeSelectOption[],
): MultiSelectOption[] {
  return people.map((person) => ({
    id: person.id,
    label: `${person.firstName} ${person.lastName}`,
    description: person.jobTitle || undefined,
    avatarName: `${person.firstName} ${person.lastName}`.trim(),
  }));
}

export function SearchableEmployeeSelect({
  name,
  options,
  defaultValue,
  required = false,
  placeholder,
  searchPlaceholder,
  emptyLabel,
}: {
  name: string;
  options: EmployeeSelectOption[];
  defaultValue?: number | string | null;
  required?: boolean;
  placeholder: string;
  searchPlaceholder: string;
  emptyLabel: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const initialId = defaultValue ? Number(defaultValue) : null;
  const [selectedId, setSelectedId] = useState<number | null>(initialId);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.id === selectedId);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("uk-UA");
    if (!normalized) return options;
    return options.filter((option) =>
      `${option.firstName} ${option.lastName} ${option.jobTitle ?? ""}`
        .toLocaleLowerCase("uk-UA")
        .includes(normalized),
    );
  }, [options, query]);

  return (
    <div
      className="searchable-select"
      ref={rootRef}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      <input
        type="hidden"
        name={name}
        value={selectedId ?? ""}
        required={required}
      />
      <button
        type="button"
        className="searchable-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>
          {selected
            ? `${selected.firstName} ${selected.lastName}`
            : placeholder}
        </span>
        {selected && !required ? (
          <X
            size={15}
            aria-label={placeholder}
            onClick={(event) => {
              event.stopPropagation();
              setSelectedId(null);
            }}
          />
        ) : (
          <ChevronDown size={15} />
        )}
      </button>
      {open && (
        <div className="searchable-select-menu">
          <label>
            <Search size={15} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder}
              autoFocus
            />
          </label>
          <div
            role="listbox"
            aria-label={placeholder}
            // Safari does not focus buttons on click: keep focus where it is
            // so the blur handler does not close the menu before the click.
            onMouseDown={(event) => event.preventDefault()}
          >
            {filtered.map((option) => (
              <button
                type="button"
                role="option"
                aria-selected={option.id === selectedId}
                key={option.id}
                onClick={() => {
                  setSelectedId(option.id);
                  setOpen(false);
                  setQuery("");
                }}
              >
                <Avatar
                  size="sm"
                  firstName={option.firstName}
                  lastName={option.lastName}
                />
                <span>
                  <strong>
                    {option.firstName} {option.lastName}
                  </strong>
                  {option.jobTitle && <small>{option.jobTitle}</small>}
                </span>
                {option.id === selectedId && <Check size={15} />}
              </button>
            ))}
            {filtered.length === 0 && <EmptyState>{emptyLabel}</EmptyState>}
          </div>
        </div>
      )}
    </div>
  );
}
