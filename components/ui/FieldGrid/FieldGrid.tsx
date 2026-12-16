import type { ReactNode } from "react";
import { fieldValue } from "@/components/ui/FieldList";

/**
 * Fields in two equal columns, one column on phones. Children are FieldCell
 * items, filled row by row (left, right, left, right…).
 */
export function FieldGrid({ children }: { children: ReactNode }) {
  return (
    <dl className="m-0 grid grid-cols-2 gap-x-8 max-[640px]:grid-cols-1">
      {children}
    </dl>
  );
}

/** One field: grey icon on the left, label above the value. */
export function FieldCell({
  icon,
  label,
  value,
  extra,
}: {
  icon?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  /** Small muted line under the value. */
  extra?: ReactNode;
}) {
  return (
    <div
      className={`grid min-w-0 content-start gap-x-3 gap-y-0.5 py-1.5 ${icon ? "grid-cols-[16px_minmax(0,1fr)]" : ""}`}
    >
      {icon && (
        <span
          className="row-span-3 inline-flex pt-px text-muted [&_svg]:size-4 [&_svg]:stroke-[1.75]"
          aria-hidden="true"
        >
          {icon}
        </span>
      )}
      <dt className="text-(length:--text-sm) leading-[1.4] font-normal text-muted">
        {label}
      </dt>
      {/* `!` beats the unlayered global `a { color: inherit }`. */}
      <dd className="m-0 min-w-0 text-(length:--text-nav) leading-[1.4] font-medium wrap-anywhere text-black [&_a]:text-info-text! [&_a:hover]:underline">
        {fieldValue(value)}
      </dd>
      {extra && (
        <dd className="m-0 min-w-0 text-(length:--text-xs) leading-[1.4] text-muted">
          {extra}
        </dd>
      )}
    </div>
  );
}
