import type { ReactNode } from "react";

/** Scrolling middle part of a dialog, between DialogHeader and DialogActions. */
export function DialogBody({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className ? `dialog-body ${className}` : "dialog-body"}>
      {children}
    </div>
  );
}
