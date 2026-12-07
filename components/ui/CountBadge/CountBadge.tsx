import type { ComponentProps } from "react";

export type CountBadgeVariant = "solid" | "soft" | "tag";

export type CountBadgeProps = ComponentProps<"span"> & {
  /**
   * `solid`: small yellow circle on tabs and icons (default).
   * `soft`: pale yellow pill in panel headings.
   * `tag`: wider pill that fits an icon before the number.
   */
  variant?: CountBadgeVariant;
};

/** Number badge for counters: unread, pending, open items. */
export function CountBadge({
  variant = "solid",
  className,
  ...props
}: CountBadgeProps) {
  return (
    <span
      {...props}
      className={["count-badge", `count-badge-${variant}`, className]
        .filter(Boolean)
        .join(" ")}
    />
  );
}
