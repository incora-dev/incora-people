import type { ComponentType, HTMLAttributes, ReactNode } from "react";

import {
  EMPTY_STATE_ICON_SIZE,
  emptyStateClassName,
  type EmptyStateStyleProps,
} from "@/components/ui/empty-state-styles";

export type EmptyStateProps = Omit<HTMLAttributes<HTMLElement>, "title"> &
  EmptyStateStyleProps & {
    /** Element to render; use `p`, `li` or `span` where a <div> is not valid. */
    as?: "div" | "p" | "li" | "span";
    /** Icon component (for example from lucide-react), sized by the variant. */
    icon?: ComponentType<{ size?: number }>;
    /** Short bold heading shown before the message. */
    title?: ReactNode;
    /** Optional button or link shown after the message. */
    action?: ReactNode;
  };

/** "Nothing here yet" message for empty lists, panels and search results. */
export function EmptyState({
  as: Element = "div",
  variant = "compact",
  icon: Icon,
  title,
  action,
  className,
  children,
  ...props
}: EmptyStateProps) {
  return (
    <Element {...props} className={emptyStateClassName({ variant, className })}>
      {Icon && <Icon size={EMPTY_STATE_ICON_SIZE[variant]} />}
      {title && <strong className="empty-state-title">{title}</strong>}
      {children}
      {action && <span className="empty-state-action">{action}</span>}
    </Element>
  );
}
