import type { LucideIcon } from "lucide-react";
import type { HTMLAttributes, ReactNode } from "react";

export type PageHeaderProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  /** The page's only <h1>. */
  title: ReactNode;
  /** Decorative icon left of the title. */
  icon?: LucideIcon;
  /** Muted line under the title. */
  description?: ReactNode;
  /** Buttons on the right, passed as they are. */
  actions?: ReactNode;
};

/** Top of a page: h1, description and actions on one row. */
export function PageHeader({
  title,
  icon: Icon,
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
        <h1 className="flex items-center gap-2 text-xl! font-medium!">
          {Icon && (
            <Icon
              className="shrink-0"
              size={20}
              strokeWidth={2.5}
              aria-hidden="true"
            />
          )}
          <span>{title}</span>
        </h1>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </section>
  );
}
