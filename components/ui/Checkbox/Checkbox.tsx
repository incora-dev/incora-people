import type { ComponentProps, ReactNode } from "react";

export type CheckboxProps = Omit<
  ComponentProps<"input">,
  "type" | "className" | "children" | "ref"
> & {
  /** Text next to the box. Without it, give the input an `aria-label`. */
  children?: ReactNode;
  /** Classes for the wrapping label: placement only, not the box itself. */
  className?: string;
  /** Shows a dash, e.g. "select all" when only some rows are selected. */
  indeterminate?: boolean;
  /** Caption that table cards show on phones through `attr(data-label)`. */
  "data-label"?: string;
};

/** Yellow checkbox (size from --checkbox-size) with its label; the one checkbox style of the app. */
export function Checkbox({
  children,
  className,
  indeterminate,
  "data-label": dataLabel,
  ...props
}: CheckboxProps) {
  return (
    <label
      className={["checkbox", className].filter(Boolean).join(" ")}
      data-label={dataLabel}
    >
      <input
        {...props}
        type="checkbox"
        className="checkbox-input"
        ref={(input) => {
          if (input) input.indeterminate = Boolean(indeterminate);
        }}
      />
      {children}
    </label>
  );
}
