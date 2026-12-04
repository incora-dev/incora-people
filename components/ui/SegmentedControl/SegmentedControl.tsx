"use client";

import type { KeyboardEvent, ReactNode } from "react";

import { rovingIndex } from "@/components/ui/roving-focus";

export type SegmentedOption<T extends string> = {
  value: T;
  label: ReactNode;
  /** Icon before the label. */
  icon?: ReactNode;
  /** Muted counter after the label, e.g. "Active 3". */
  count?: ReactNode;
};

export type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[];
  /** The chosen option; `null` when nothing is chosen yet. */
  value: T | null;
  onChange: (value: T) => void;
  ariaLabel?: string;
  /** Stretch to the container width with equal-width options. */
  block?: boolean;
  className?: string;
};

/**
 * Pill switch for one choice out of a few (role="radiogroup"). The checked
 * option is the only one in the Tab order; arrow keys, Home and End move
 * between options and choose them.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  block = false,
  className,
}: SegmentedControlProps<T>) {
  const checkedIndex = options.findIndex((option) => option.value === value);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const radios = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    );
    const next = rovingIndex(
      event.key,
      radios.indexOf(event.target as HTMLButtonElement),
      radios.length,
    );
    if (next === null) return;
    event.preventDefault();
    radios[next]?.focus();
    onChange(options[next].value);
  }

  return (
    <div
      className={["segmented", block && "segmented-block", className]
        .filter(Boolean)
        .join(" ")}
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            type="button"
            key={option.value}
            className={
              checked
                ? "segmented-option segmented-option-active"
                : "segmented-option"
            }
            role="radio"
            aria-checked={checked}
            tabIndex={checked || (checkedIndex < 0 && index === 0) ? 0 : -1}
            onClick={() => onChange(option.value)}
          >
            {option.icon}
            {option.label}
            {option.count !== undefined && (
              <span className="segmented-count">{option.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
