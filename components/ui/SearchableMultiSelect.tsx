"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";

export type MultiSelectOption = {
  id: number;
  label: string;
  /** Secondary line under the label, also matched by search. */
  description?: string;
  /** Name shown as initials in a small avatar before the label. */
  avatarName?: string;
};

/**
 * Searchable multi-select with removable chips. The selected ids are
 * submitted as a JSON array in a hidden input named `name`.
 */
export function SearchableMultiSelect({
  name,
  options,
  defaultValue = [],
  label,
  placeholder,
  searchPlaceholder,
  emptyLabel,
  selectedLabel,
}: {
  name: string;
  options: MultiSelectOption[];
  defaultValue?: number[];
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyLabel: string;
  selectedLabel: (count: number) => string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>(() =>
    [...new Set(defaultValue)].filter((id) =>
      options.some((item) => item.id === id),
    ),
  );
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = options.filter((option) => selectedIds.includes(option.id));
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

  function toggle(id: number) {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  return (
    <div
      className="searchable-select searchable-multi-select"
      ref={rootRef}
      onBlur={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      <span className="field-label">{label}</span>
      <input type="hidden" name={name} value={JSON.stringify(selectedIds)} />
      <button
        ref={triggerRef}
        type="button"
        className="searchable-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>
          {selected.length > 0 ? selectedLabel(selected.length) : placeholder}
        </span>
        <ChevronDown size={15} />
      </button>
      {selected.length > 0 && (
        <div className="searchable-select-chips">
          {selected.map((option) => (
            <button
              type="button"
              key={option.id}
              onClick={() => toggle(option.id)}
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
            aria-label={label}
            aria-multiselectable="true"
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
                  onClick={() => toggle(option.id)}
                >
                  <span className="searchable-select-checkbox" aria-hidden>
                    {isSelected && <Check size={12} strokeWidth={3} />}
                  </span>
                  {option.avatarName && (
                    <Avatar size="sm" name={option.avatarName} />
                  )}
                  <span>
                    <strong>{option.label}</strong>
                    {option.description && <small>{option.description}</small>}
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && <p>{emptyLabel}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
