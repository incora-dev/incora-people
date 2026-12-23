"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { Avatar } from "../Avatar";
import { EmptyState } from "../EmptyState";
import { useFieldError } from "../Field";
import { FormError } from "../FormError";

export type SearchableSelectOption = {
  id: number;
  label: string;
  /** Secondary line under the label, also matched by search. */
  description?: string;
  /** Name shown as initials in a small avatar before the label. */
  avatarName?: string;
};

export type EmployeeSelectOption = {
  id: number;
  firstName: string;
  lastName: string;
  jobTitle?: string;
};

/** Employees as options: name, job title and an initials avatar. */
export function employeeSelectOptions(
  people: EmployeeSelectOption[],
): SearchableSelectOption[] {
  return people.map((person) => ({
    id: person.id,
    label: `${person.firstName} ${person.lastName}`,
    description: person.jobTitle || undefined,
    avatarName: `${person.firstName} ${person.lastName}`.trim(),
  }));
}

type CommonProps = {
  name: string;
  options: SearchableSelectOption[];
  placeholder: string;
  searchPlaceholder: string;
  emptyLabel: string;
};

export type SearchableSelectProps = CommonProps &
  (
    | {
        /** One value, submitted as the option id. */
        multiOptions?: false;
        defaultValue?: number | string | null;
        required?: boolean;
        /** Called with the picked option's id. */
        onValueChange?: (id: number) => void;
      }
    | {
        /** Several values with removable chips, submitted as a JSON id array. */
        multiOptions: true;
        defaultValue?: number[];
        /** Visible field name; the multi-select renders its own. */
        label: string;
        selectedLabel: (count: number) => string;
        /** At least one value. The multi-select shows its own error. */
        required?: boolean;
      }
  );

/**
 * Ids selected on mount. A single value is kept even when it is not among the
 * options (for example an inactive manager), so saving the form does not clear
 * it; several values keep only known options.
 */
export function initialSelectedIds(
  props: { options: SearchableSelectOption[] } & (
    | { multiOptions?: false; defaultValue?: number | string | null }
    | { multiOptions: true; defaultValue?: number[] }
  ),
): number[] {
  if (!props.multiOptions) {
    const id = Number(props.defaultValue);
    return props.defaultValue && Number.isFinite(id) ? [id] : [];
  }
  return [...new Set(props.defaultValue ?? [])].filter((id) =>
    props.options.some((option) => option.id === id),
  );
}

/** Searchable select for one option or, with `multiOptions`, several. */
export function SearchableSelect(props: SearchableSelectProps) {
  const { name, options, placeholder, searchPlaceholder, emptyLabel } = props;
  const multi = props.multiOptions === true;
  const required = Boolean(props.required);
  const { t } = useI18n();
  // The single select sits in a Field, which shows its error; the
  // multi-select names itself, so it shows its own in the same way.
  const { error, errorId, captureProps } = useFieldError();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const checkRef = useRef<HTMLInputElement>(null);
  const pickedRef = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [selectedIds, setSelectedIds] = useState(() =>
    initialSelectedIds(props),
  );
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = options.filter((option) => selectedIds.includes(option.id));

  // A hidden input is never validated, so a visually hidden text input
  // carries the required check, like the browser's own controls.
  useEffect(() => {
    checkRef.current?.setCustomValidity(
      selectedIds.length ? "" : t("Choose a value."),
    );
  }, [selectedIds, t]);

  // Picking sets state, not the input, so tell the field to check again.
  useEffect(() => {
    if (!pickedRef.current) {
      pickedRef.current = true;
      return;
    }
    checkRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [selectedIds]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("uk-UA");
    if (!normalized) return options;
    return options.filter((option) =>
      `${option.label} ${option.description ?? ""}`
        .toLocaleLowerCase("uk-UA")
        .includes(normalized),
    );
  }, [options, query]);

  // The menu is fixed to the trigger so it is not clipped by a scrolling
  // ancestor such as a dialog body.
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      if (window.matchMedia("(max-width: 560px)").matches) {
        // Narrow screens use the bottom sheet from the stylesheet.
        menu.removeAttribute("style");
        return;
      }
      const gap = 6;
      const box = trigger.getBoundingClientRect();
      const height = menu.offsetHeight;
      const below = window.innerHeight - box.bottom - gap;
      const top =
        below < height && box.top - gap > below
          ? box.top - gap - height
          : box.bottom + gap;
      Object.assign(menu.style, {
        position: "fixed",
        top: `${top}px`,
        left: `${box.left}px`,
        right: "auto",
        width: `${box.width}px`,
      });
      // A transformed or filtered ancestor offsets fixed positioning;
      // correct by the measured difference.
      const placed = menu.getBoundingClientRect();
      menu.style.top = `${2 * top - placed.top}px`;
      menu.style.left = `${2 * box.left - placed.left}px`;
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, filtered.length, selectedIds.length]);

  function pick(id: number) {
    if (!props.multiOptions) {
      props.onValueChange?.(id);
      setSelectedIds([id]);
      setOpen(false);
      setQuery("");
      return;
    }
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  const triggerText = multi
    ? selected.length > 0 && props.multiOptions
      ? props.selectedLabel(selected.length)
      : placeholder
    : (selected[0]?.label ?? placeholder);

  return (
    <div
      className={
        multi
          ? "searchable-select searchable-multi-select"
          : "searchable-select"
      }
      ref={rootRef}
      {...(multi ? captureProps : {})}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      {props.multiOptions && <span className="field-label">{props.label}</span>}
      <input
        type="hidden"
        name={name}
        value={multi ? JSON.stringify(selectedIds) : (selectedIds[0] ?? "")}
      />
      {required && (
        <input
          ref={checkRef}
          className="sr-only!"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={selectedIds.length ? "selected" : ""}
          onChange={() => undefined}
          onFocus={() => triggerRef.current?.focus()}
        />
      )}
      <button
        ref={triggerRef}
        type="button"
        className="searchable-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{triggerText}</span>
        {!multi && selected.length > 0 && !required ? (
          <X
            size={15}
            aria-label={placeholder}
            onClick={(event) => {
              event.stopPropagation();
              setSelectedIds([]);
            }}
          />
        ) : (
          <ChevronDown size={15} />
        )}
      </button>
      {multi && selected.length > 0 && (
        <div className="searchable-select-chips">
          {selected.map((option) => (
            <button
              type="button"
              key={option.id}
              onClick={() => pick(option.id)}
              aria-label={option.label}
            >
              {option.label}
              <X size={12} />
            </button>
          ))}
        </div>
      )}
      {open && (
        <div className="searchable-select-menu" ref={menuRef}>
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
            aria-label={props.multiOptions ? props.label : placeholder}
            aria-multiselectable={multi || undefined}
            // Safari does not focus buttons on click: keep focus where it is
            // so the blur handler does not close the menu before the click.
            onMouseDown={(event) => event.preventDefault()}
          >
            {filtered.map((option) => {
              const isSelected = selectedIds.includes(option.id);
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  key={option.id}
                  className={option.avatarName ? undefined : "without-avatar"}
                  onClick={() => pick(option.id)}
                >
                  {multi && (
                    <span className="searchable-select-checkbox" aria-hidden />
                  )}
                  {option.avatarName && (
                    <Avatar size="sm" name={option.avatarName} />
                  )}
                  <span>
                    <strong>{option.label}</strong>
                    {option.description && <small>{option.description}</small>}
                  </span>
                  {!multi && isSelected && <Check size={15} />}
                </button>
              );
            })}
            {filtered.length === 0 && <EmptyState>{emptyLabel}</EmptyState>}
          </div>
        </div>
      )}
      {multi && error && (
        <FormError id={errorId} role={undefined}>
          {error}
        </FormError>
      )}
    </div>
  );
}
