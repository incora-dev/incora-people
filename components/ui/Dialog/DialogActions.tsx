import type { ReactNode } from "react";

/** Row of dialog buttons, aligned right (stacked on narrow screens). */
export function DialogActions({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={className ? `dialog-actions ${className}` : "dialog-actions"}
    >
      {children}
    </div>
  );
}
