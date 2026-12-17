"use client";

import { type ReactNode, useId, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

/**
 * Bordered block whose header row shows or hides its content, like a folder
 * in the employee Documents tab. Actions sit outside the toggle button, so
 * clicking them never collapses the section.
 */
export function CollapsibleSection({
  title,
  icon,
  meta,
  badge,
  actions,
  defaultOpen = true,
  children,
}: {
  title: ReactNode;
  /** Line icon before the title. */
  icon?: ReactNode;
  /** Muted text after the title, such as a count. */
  meta?: ReactNode;
  /** Shown right under the title, such as an access chip. */
  badge?: ReactNode;
  /** Buttons at the right end of the header. */
  actions?: ReactNode;
  defaultOpen?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section className="grid gap-2 rounded-[var(--radius-lg)] border border-neutral-bg p-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left text-inherit"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((value) => !value)}
        >
          <Chevron size={18} className="shrink-0" aria-hidden />
          {icon && (
            <span className="inline-flex shrink-0 [&_svg]:size-5" aria-hidden>
              {icon}
            </span>
          )}
          <span className="grid min-w-0 justify-items-start gap-1">
            <span className="flex min-w-0 max-w-full items-center gap-2">
              <strong className="min-w-0 truncate font-medium">{title}</strong>
              {meta !== undefined && <span className="text-muted">{meta}</span>}
            </span>
            {badge}
          </span>
        </button>
        {actions && (
          <div className="flex shrink-0 items-center gap-1">{actions}</div>
        )}
      </div>
      {/* Chevron (18px) + gap (12px): content lines up with the icon. */}
      <div id={contentId} hidden={!open} className="pl-[30px]">
        {children}
      </div>
    </section>
  );
}
