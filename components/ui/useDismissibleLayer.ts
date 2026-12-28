"use client";

import { useEffect, useRef, type RefObject } from "react";

export function useDismissibleLayer(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onDismiss: () => void,
) {
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!open) return;

    function dismissOnOutsidePointer(event: PointerEvent) {
      const container = containerRef.current;
      // A DateField inside the layer draws its calendar in <body>.
      if ((event.target as Element).closest?.(".date-field-calendar")) return;
      if (container && !container.contains(event.target as Node))
        onDismissRef.current();
    }

    function dismissOnEscape(event: KeyboardEvent) {
      // The first Escape closes an open calendar, not the whole layer. The
      // date input handles it first, so by now the calendar may be closed.
      if (
        event.defaultPrevented ||
        containerRef.current?.querySelector(".date-field [aria-expanded=true]")
      )
        return;
      if (event.key === "Escape") onDismissRef.current();
    }

    document.addEventListener("pointerdown", dismissOnOutsidePointer);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOnOutsidePointer);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [containerRef, open]);
}
