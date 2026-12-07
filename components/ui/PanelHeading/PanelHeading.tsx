import type { HTMLAttributes, ReactNode } from "react";

export type PanelHeadingProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "title"
> & {
  /** The panel's <h2>. */
  title: ReactNode;
  /** Muted line under the title. */
  description?: ReactNode;
  /** Search, chips or buttons on the right, passed as they are. */
  actions?: ReactNode;
};

/** Top of a panel: h2, description and actions on one row above a line. */
export function PanelHeading({
  title,
  description,
  actions,
  className,
  ...props
}: PanelHeadingProps) {
  return (
    <div
      {...props}
      className={["data-panel-heading", className].filter(Boolean).join(" ")}
    >
      <div>
        <h2>{title}</h2>
        {description && <span>{description}</span>}
      </div>
      {actions}
    </div>
  );
}
