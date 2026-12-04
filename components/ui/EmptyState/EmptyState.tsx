import type { ComponentType, HTMLAttributes, ReactNode } from "react";

/** Empty state class names and icon sizes. */
export type EmptyStateVariant = "compact" | "centered";

export type EmptyStateStyleProps = {
  /**
   * `compact` (default): one centered muted row inside a list or panel.
   * `centered`: icon, title and text stacked in the middle of a large area.
   */
  variant?: EmptyStateVariant;
  className?: string;
};

/** Icon size for each variant, so icons look the same everywhere. */
export const EMPTY_STATE_ICON_SIZE: Record<EmptyStateVariant, number> = {
  compact: 18,
  centered: 24,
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

export type EmptyStateProps = Omit<HTMLAttributes<HTMLDivElement>, "title"> &
  EmptyStateStyleProps & {
    /** Icon component (for example from lucide-react), sized by the variant. */
    icon?: ComponentType<{ size?: number }>;
    /** Short bold heading shown before the message. */
    title?: ReactNode;
    /** Optional button or link shown after the message. */
    action?: ReactNode;
  };

/** "Nothing here yet" message for empty lists, panels and search results. */
export function EmptyState({
  variant = "compact",
  icon: Icon,
  title,
  action,
  className,
  children,
  ...props
}: EmptyStateProps) {
  return (
    <div {...props} className={emptyStateClassName({ variant, className })}>
      {Icon && <Icon size={EMPTY_STATE_ICON_SIZE[variant]} />}
      {title && <strong className="empty-state-title">{title}</strong>}
      {children}
      {action && <span className="empty-state-action">{action}</span>}
    </div>
  );
}
