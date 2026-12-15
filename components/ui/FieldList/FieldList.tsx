import type { ComponentProps, ReactNode } from "react";

/** The value to show: a dash for null, undefined and blank strings. */
export function fieldValue(value: ReactNode): ReactNode {
  if (value === null || value === undefined || value === false) return "—";
  if (typeof value === "string" && !value.trim()) return "—";
  return value;
}

/** Label/value rows on one grid. */
export function FieldList({ className, ...props }: ComponentProps<"dl">) {
  return (
    <dl
      {...props}
      className={["m-0 grid", className].filter(Boolean).join(" ")}
    />
  );
}

/** One row: optional icon, label left, value right. */
export function FieldRow({
  icon,
  label,
  value,
  extra,
}: {
  icon?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  /** Small link or note under the value. */
  extra?: ReactNode;
}) {
  return (
    <div
      className={`grid grid-cols-[minmax(120px,2fr)_minmax(0,3fr)] items-center gap-4 max-[480px]:grid-cols-1 max-[480px]:gap-1 ${icon ? "min-h-9 py-2" : "py-1"}`}
    >
      <dt className="flex min-w-0 items-center gap-3 text-(length:--text-sm) leading-[1.4] font-normal text-muted">
        {icon && (
          <span
            className="inline-flex shrink-0 text-black [&_svg]:size-4 [&_svg]:stroke-[1.75]"
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
        <span>{label}</span>
      </dt>
      {/* `!` beats the unlayered global `a { color: inherit }`. */}
      <dd
        className={`m-0 grid min-w-0 justify-items-start gap-0.5 text-(length:--text-sm) leading-[1.4] font-medium wrap-anywhere text-black [&_a]:text-info-text! [&_a:hover]:underline ${icon ? "max-[480px]:ps-7" : ""}`}
      >
        {fieldValue(value)}
        {extra && (
          <span className="text-(length:--text-xs) font-normal">{extra}</span>
        )}
      </dd>
    </div>
  );
}
