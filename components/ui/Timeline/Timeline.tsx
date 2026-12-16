import type { ReactNode } from "react";

export type TimelineEntry = {
  key: string;
  icon: ReactNode;
  title: ReactNode;
  /** Muted line under the title. */
  detail?: ReactNode;
  /** Date or period length, on the right. */
  date: ReactNode;
};

/**
 * Vertical timeline: icons in grey circles joined by a thin line, a line
 * between the entries. Entries keep the given order.
 */
export function Timeline({ items }: { items: TimelineEntry[] }) {
  return (
    <ol className="m-0 grid list-none p-0">
      {items.map((item) => (
        <li
          key={item.key}
          className="relative grid grid-cols-[32px_minmax(0,1fr)] gap-x-3 before:absolute before:top-[44px] before:-bottom-3 before:left-4 before:w-px before:bg-neutral-bg last:before:hidden"
        >
          <span
            className="mt-3 grid size-8 place-items-center rounded-full bg-neutral-bg text-muted [&_svg]:size-4 [&_svg]:stroke-[1.75]"
            aria-hidden="true"
          >
            {item.icon}
          </span>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 border-neutral-bg py-3 [li+li>&]:border-t">
            <span className="grid min-w-0 gap-0.5">
              <span className="text-(length:--text-nav) leading-[1.4] font-medium wrap-anywhere text-black">
                {item.title}
              </span>
              {item.detail && (
                <span className="text-(length:--text-xs) leading-[1.4] wrap-anywhere text-muted">
                  {item.detail}
                </span>
              )}
            </span>
            <span className="text-(length:--text-xs) leading-[1.4] whitespace-nowrap text-muted">
              {item.date}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
