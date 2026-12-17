import type { ReactNode } from "react";

export type TooltipProps = {
  /** Text in the bubble. */
  text: string;
  /**
   * The trigger. It keeps its own accessible name (aria-label or text): the
   * bubble is visual only. Make it focusable when it is not inside a button.
   */
  children: ReactNode;
  /** Edge of the trigger the bubble lines up with; `end` near the right side. */
  align?: "start" | "end";
  className?: string;
};

/** Light text bubble under its trigger, shown on hover and keyboard focus. */
export function Tooltip({
  text,
  children,
  align = "start",
  className,
}: TooltipProps) {
  return (
    <span
      className={["group/tooltip relative inline-flex", className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
      <span
        aria-hidden
        className={`pointer-events-none invisible absolute top-full z-10 ${align === "end" ? "right-0" : "left-0"} mt-1 w-max max-w-56 rounded-md border border-neutral-bg bg-surface px-2 py-1 text-left text-(length:--text-xs) leading-normal font-normal text-black opacity-0 shadow-md group-focus-within/tooltip:visible group-focus-within/tooltip:opacity-100 group-hover/tooltip:visible group-hover/tooltip:opacity-100`}
      >
        {text}
      </span>
    </span>
  );
}
