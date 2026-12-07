import type { ComponentProps, ReactNode } from "react";

export type SwitchProps = Omit<
  ComponentProps<"input">,
  "type" | "role" | "className" | "children" | "ref"
> & {
  /** Text next to the track. Without it, give the input an `aria-label`. */
  children?: ReactNode;
  /** Classes for the wrapping label: placement only, not the track itself. */
  className?: string;
  /** Caption that table cards show on phones through `attr(data-label)`. */
  "data-label"?: string;
};

/**
 * On/off switch for settings that apply at once; form values that wait for Save use Checkbox.
 * Shares the `.checkbox` label base (spacing, disabled, focus, phone caption).
 */
export function Switch({
  children,
  className,
  "data-label": dataLabel,
  ...props
}: SwitchProps) {
  return (
    <label
      className={["checkbox switch", className].filter(Boolean).join(" ")}
      data-label={dataLabel}
    >
      <input
        {...props}
        type="checkbox"
        role="switch"
        className="switch-input"
      />
      {children}
    </label>
  );
}
