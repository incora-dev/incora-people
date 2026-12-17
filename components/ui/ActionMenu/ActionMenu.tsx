"use client";

import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { ChevronDown, Ellipsis } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "../Button";
import { ConfirmActionDialog, type DataTableRowAction } from "../DataTable";
import { useDismissibleLayer } from "../useDismissibleLayer";
import { Tooltip } from "../Tooltip";

export type ActionMenuItem = DataTableRowAction & {
  /** Why the item is disabled; shown as its tooltip. */
  hint?: string;
};

/** Three-dot menu; positioned fixed so a table's scroll box cannot clip it. */
export function ActionMenu({
  actions,
  label,
  ariaLabel,
}: {
  actions: ActionMenuItem[];
  /** Name of the menu panel; defaults to "More actions". */
  ariaLabel?: string;
  /** Text button with a caret ("Add ▾") instead of the three dots. */
  label?: ReactNode;
}) {
  const { t } = useI18n();
  const anchorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{
    top: number;
    right: number;
  } | null>(null);
  const [confirming, setConfirming] = useState<DataTableRowAction | null>(null);
  useDismissibleLayer(position !== null, anchorRef, () => setPosition(null));
  // The panel is fixed to where the button was: close it once the page or
  // the table scrolls or resizes, so it never floats over another row.
  useEffect(() => {
    if (!position) return;
    const close = () => setPosition(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [position]);
  // Keyboard users land on the first item when the menu opens.
  const isOpen = position !== null;
  useEffect(() => {
    if (!isOpen) return;
    panelRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]')
      ?.focus({ preventScroll: true });
  }, [isOpen]);

  function closeAndReturnFocus() {
    setPosition(null);
    triggerRef.current?.focus({ preventScroll: true });
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]',
      ) ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "ArrowDown"
        ? (current + 1) % items.length
        : event.key === "ArrowUp"
          ? (current - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : null;
    if (next !== null) {
      event.preventDefault();
      items[next].focus({ preventScroll: true });
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeAndReturnFocus();
    } else if (event.key === "Tab") {
      setPosition(null);
    }
  }

  if (actions.length === 0) return null;
  return (
    <div className="employee-leave-row-menu" ref={anchorRef}>
      <Button
        ref={triggerRef}
        type="button"
        variant={label ? "ghost" : "icon"}
        aria-label={label ? undefined : t("More actions")}
        tooltip={label ? undefined : t("More actions")}
        aria-haspopup="menu"
        aria-expanded={position !== null}
        onClick={(event) => {
          if (position) {
            setPosition(null);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setPosition({
            top: rect.bottom + 4,
            right: window.innerWidth - rect.right,
          });
        }}
      >
        {label ? (
          <>
            {label} <ChevronDown size={16} aria-hidden="true" />
          </>
        ) : (
          <Ellipsis size={16} />
        )}
      </Button>
      {position && (
        <div
          ref={panelRef}
          className="dropdown-panel employee-leave-menu-panel"
          role="menu"
          aria-label={ariaLabel ?? t("More actions")}
          onKeyDown={moveFocus}
          style={{
            position: "fixed",
            top: position.top,
            right: position.right,
          }}
        >
          {actions.map((action) => {
            const Icon = action.icon;
            return (
              <Tooltip text={action.hint} key={action.label} className="grid">
                <button
                  type="button"
                  role="menuitem"
                  className={action.danger ? "danger" : undefined}
                  // aria-disabled keeps the reason tooltip working on hover.
                  aria-disabled={action.disabled || undefined}
                  aria-label={
                    action.hint ? `${action.label}. ${action.hint}` : undefined
                  }
                  onClick={() => {
                    if (action.disabled) return;
                    setPosition(null);
                    // Any action with a confirmation title asks first, red or not.
                    if (action.danger || action.confirmTitle)
                      setConfirming(action);
                    else action.onClick?.();
                  }}
                >
                  <Icon size={15} />
                  {action.label}
                </button>
              </Tooltip>
            );
          })}
        </div>
      )}
      {confirming && (
        <ConfirmActionDialog
          action={confirming}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            setConfirming(null);
            confirming.onClick?.();
          }}
        />
      )}
    </div>
  );
}
