import type { HTMLAttributes, ReactNode } from "react";

export type PageHeaderProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  /** The page's only <h1>. */
  title: ReactNode;
  /** Muted line under the title. */
  description?: ReactNode;
  /** Buttons on the right, passed as they are. */
  actions?: ReactNode;
};

/** Top of a page: h1, description and actions on one row. */
export function PageHeader({
  title,
  description,
  actions,
  className,
  ...props
}: PageHeaderProps) {
  return (
    <section
      {...props}
      className={["page-heading-row", className].filter(Boolean).join(" ")}
    >
      <div>
        {/* `!` because the global h1 rule is unlayered and beats utilities. */}
        <h1 className="text-xl! font-medium!">{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </section>
  );
}
