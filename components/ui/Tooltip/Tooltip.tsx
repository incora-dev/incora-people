"use client";

import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { FocusEvent, PointerEvent, ReactElement, ReactNode } from "react";

export type TooltipProps = {
  /** Text in the bubble. Without it the trigger renders alone. */
  text?: string;
  /**
   * The trigger: one element with its own accessible name. It gets the text
   * as its description (aria-describedby). Make it focusable when it is not
   * inside a button.
   */
  children: ReactNode;
  /** Classes of the wrapper, `inline-flex` by default; `grid` fills a menu row. */
  className?: string;
};

/** Gap between the bubble and the window edge. */
const EDGE = 8;
/** Gap between the bubble and its trigger. */
const GAP = 4;

/** Left edge of a bubble under `left`, moved so it stays inside the window. */
export function bubbleLeft(left: number, width: number, viewport: number) {
  return Math.max(EDGE, Math.min(left, viewport - width - EDGE));
}

/** Top edge of a bubble: under the trigger, or above it when it fits only there. */
export function bubbleTop(
  triggerTop: number,
  triggerBottom: number,
  height: number,
  viewport: number,
) {
  const below = triggerBottom + GAP;
  const above = triggerTop - GAP - height;
  return below + height > viewport - EDGE && above >= EDGE ? above : below;
}

/**
 * Light text bubble at its trigger, shown on mouse hover and keyboard focus
 * and hidden by Escape, scrolling and resizing. It is fixed to the window, so
 * scrolling containers do not clip it, and it stays inside the window.
 */
export function Tooltip({ text, children, className }: TooltipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const hide = () => setOpen(false);

  useLayoutEffect(() => {
    const trigger = triggerRef.current?.getBoundingClientRect();
    const bubble = bubbleRef.current;
    if (!open || !trigger || !bubble) return;
    const left = bubbleLeft(trigger.left, bubble.offsetWidth, innerWidth);
    const top = bubbleTop(
      trigger.top,
      trigger.bottom,
      bubble.offsetHeight,
      innerHeight,
    );
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    // A transformed or filtered ancestor moves `fixed`: correct by the offset.
    const placed = bubble.getBoundingClientRect();
    bubble.style.left = `${2 * left - placed.left}px`;
    bubble.style.top = `${2 * top - placed.top}px`;
    bubble.style.visibility = "visible";
  }, [open]);

  // A fixed bubble would stay behind while the page scrolls or resizes.
  useEffect(() => {
    if (!open) return;
    addEventListener("scroll", hide, true);
    addEventListener("resize", hide);
    return () => {
      removeEventListener("scroll", hide, true);
      removeEventListener("resize", hide);
    };
  }, [open]);

  const trigger =
    text && isValidElement<{ "aria-label"?: string }>(children)
      ? // No description when it only repeats the accessible name.
        children.props["aria-label"] === text
        ? children
        : cloneElement(children as ReactElement<Record<string, unknown>>, {
            "aria-describedby": id,
          })
      : children;

  return (
    // The wrapper stays without text too, so a focused trigger keeps focus
    // when its text comes or goes; `contents` keeps it out of the layout.
    <span
      ref={triggerRef}
      className={text ? (className ?? "inline-flex") : "contents"}
      // Mouse only: a tap would leave the bubble open.
      onPointerEnter={(event: PointerEvent) => {
        if (text && event.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={hide}
      onFocus={(event: FocusEvent) => {
        if (text && event.target.matches(":focus-visible")) setOpen(true);
      }}
      onBlur={hide}
      onKeyDown={(event) => {
        if (event.key === "Escape") hide();
      }}
    >
      {trigger}
      {text && (
        <span id={id} hidden>
          {text}
        </span>
      )}
      {text && open && (
        <span
          ref={bubbleRef}
          role="tooltip"
          aria-hidden
          style={{ top: 0, left: 0, visibility: "hidden" }}
          className="pointer-events-none fixed z-50 w-max max-w-56 rounded-md border border-neutral-bg bg-surface px-2 py-1 text-left text-(length:--text-xs) leading-normal font-normal tracking-normal whitespace-normal text-black normal-case shadow-md"
        >
          {text}
        </span>
      )}
    </span>
  );
}
