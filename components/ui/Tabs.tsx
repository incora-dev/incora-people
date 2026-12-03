"use client";

import type { KeyboardEvent, ReactNode } from "react";

import { rovingIndex } from "@/components/ui/roving-focus";

export type TabItem<T extends string> = {
  value: T;
  label: ReactNode;
  /** Small counter badge after the label. */
  count?: ReactNode;
  /** DOM id of the tab, so a panel can point back with aria-labelledby. */
  id?: string;
  /** DOM id of the panel this tab shows (aria-controls). */
  controls?: string;
};

export type TabsProps<T extends string> = {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
};

/**
 * Underlined tab strip (role="tablist"). The selected tab is the only one in
 * the Tab order; arrow keys, Home and End move between tabs and select them.
 * For tabs that navigate to URLs or hashes, use TabNav and TabLink instead.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: TabsProps<T>) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    );
    const next = rovingIndex(
      event.key,
      tabs.indexOf(event.target as HTMLButtonElement),
      tabs.length,
      "horizontal",
    );
    if (next === null) return;
    event.preventDefault();
    tabs[next]?.focus();
    onChange(items[next].value);
  }

  return (
    <div
      className={["tabs", className].filter(Boolean).join(" ")}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <button
            type="button"
            key={item.value}
            id={item.id}
            className={selected ? "tab tab-active" : "tab"}
            role="tab"
            aria-selected={selected}
            aria-controls={item.controls}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.value)}
          >
            {item.label}
            {item.count !== undefined && (
              <span className="tab-count">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
