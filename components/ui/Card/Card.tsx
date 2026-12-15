import type { ComponentProps, ReactNode } from "react";

export type CardProps = Omit<ComponentProps<"article">, "title"> & {
  /** The card's <h2>, shown in small caps like the home side cards. */
  title: ReactNode;
  /** Line icon at the right end of the header. */
  icon?: ReactNode;
  /** Buttons in the header, before the icon. */
  actions?: ReactNode;
};

/**
 * White card with an uppercase title row above a 1px line, like the home
 * "Needs your action" block. Border, radius and shadow come from .panel.
 * `!` beats unlayered global rules (h2, `* { box-sizing }`).
 */
export function Card({
  title,
  icon,
  actions,
  className,
  children,
  ...props
}: CardProps) {
  return (
    <article
      {...props}
      className={["panel grid min-w-0 content-start gap-2 p-4", className]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Fixed 18px row: 28px buttons overflow it evenly, so every header matches. */}
      <div className="box-content! flex h-[18px] items-center justify-between gap-3 border-b border-neutral-bg pb-3">
        <h2 className="m-0! min-w-0 text-(length:--text-xs)! leading-[1.3]! font-medium tracking-[0.12em]! text-muted uppercase">
          {title}
        </h2>
        {(actions || icon) && (
          <div className="flex shrink-0 items-center gap-2">
            {actions}
            {icon && (
              <span
                className="inline-flex text-black [&_svg]:size-[18px]"
                aria-hidden="true"
              >
                {icon}
              </span>
            )}
          </div>
        )}
      </div>
      {children}
    </article>
  );
}
