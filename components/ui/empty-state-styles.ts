/**
 * Shared empty state class names and icon sizes. Plain TypeScript with no JSX,
 * so tests and server code can import it.
 */
export type EmptyStateVariant = "compact" | "centered" | "boxed";

export type EmptyStateStyleProps = {
  /**
   * `compact` (default): one muted row inside a list or panel.
   * `centered`: icon, title and text stacked in the middle of a large area.
   * `boxed`: a dashed box, for profile cards.
   */
  variant?: EmptyStateVariant;
  className?: string;
};

/** Icon size for each variant, so icons look the same everywhere. */
export const EMPTY_STATE_ICON_SIZE: Record<EmptyStateVariant, number> = {
  compact: 18,
  centered: 24,
  boxed: 18,
};

export function emptyStateClassName({
  variant = "compact",
  className,
}: EmptyStateStyleProps = {}) {
  return [
    "empty-state",
    variant === "compact" ? "" : `empty-state-${variant}`,
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}
