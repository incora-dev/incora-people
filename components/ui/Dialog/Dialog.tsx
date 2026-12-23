"use client";

import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "../Button";

type ScrollLockSnapshot = {
  htmlOverflow: string;
};

let scrollLockCount = 0;
let scrollLockSnapshot: ScrollLockSnapshot | null = null;
let dialogSequence = 0;
/** Open dialogs, innermost last: Escape closes only the innermost one. */
const openDialogs: object[] = [];

const focusableSelector = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "object",
  "embed",
  "[contenteditable]",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function focusableElements(scope: HTMLElement) {
  return Array.from(
    scope.querySelectorAll<HTMLElement>(focusableSelector),
  ).filter((element) => {
    const style = window.getComputedStyle(element);
    return style.visibility !== "hidden" && style.display !== "none";
  });
}

function ensureDialogSemantics(root: HTMLElement, closeLabel: string) {
  const firstChild = Array.from(root.children).find(
    (child): child is HTMLElement => child instanceof HTMLElement,
  );
  const dialog =
    root.querySelector<HTMLElement>(
      '[role="dialog"], [role="alertdialog"], .dialog',
    ) ??
    firstChild ??
    root;
  if (!dialog) return root;

  if (!dialog.getAttribute("role")) dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  if (
    !dialog.hasAttribute("aria-label") &&
    !dialog.hasAttribute("aria-labelledby")
  ) {
    const heading = dialog.querySelector<HTMLElement>(
      "h1, h2, h3, [data-dialog-title]",
    );
    if (heading) {
      if (!heading.id) {
        dialogSequence += 1;
        heading.id = `dialog-title-${dialogSequence}`;
      }
      dialog.setAttribute("aria-labelledby", heading.id);
    } else {
      dialog.setAttribute("aria-label", "Dialog");
    }
  }

  const closeButton = dialog.querySelector<HTMLElement>("header > button");
  if (closeButton && !closeButton.getAttribute("aria-label")) {
    closeButton.setAttribute("aria-label", closeLabel);
  }
  return dialog;
}

function lockPageScroll() {
  scrollLockCount += 1;
  if (scrollLockCount > 1) return;

  const html = document.documentElement;
  scrollLockSnapshot = { htmlOverflow: html.style.overflow };
  // html only: a fixed body, or overflow on body too, makes body the sticky
  // sidebar's scroll container and the sidebar jumps.
  html.style.overflow = "hidden";
  // iOS Safari before 16 ignores overflow hidden for touch scrolling.
  document.addEventListener("touchmove", blockPageTouchScroll, {
    passive: false,
  });
}

type ScrollNode = {
  parentElement: ScrollNode | null;
  scrollHeight: number;
  clientHeight: number;
};

// shortcut: a scrollable dialog body can still hand the scroll over to the
// page at its top or bottom edge on old iOS; handle it if anyone reports it.
export function hasScrollableAncestor<T extends ScrollNode>(
  node: T | null,
  overflowY: (node: T) => string,
) {
  for (let current = node; current; current = current.parentElement as T) {
    const overflow = overflowY(current);
    if (
      (overflow === "auto" || overflow === "scroll") &&
      current.scrollHeight > current.clientHeight
    )
      return true;
  }
  return false;
}

function blockPageTouchScroll(event: TouchEvent) {
  const target = event.target instanceof Element ? event.target : null;
  const scrollable = hasScrollableAncestor(
    target,
    (element) => getComputedStyle(element).overflowY,
  );
  if (!scrollable) event.preventDefault();
}

function unlockPageScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount > 0 || !scrollLockSnapshot) return;

  document.documentElement.style.overflow = scrollLockSnapshot.htmlOverflow;
  scrollLockSnapshot = null;
  document.removeEventListener("touchmove", blockPageTouchScroll);
}

export function DialogBackdrop({
  children,
  onClose,
  className = "dialog-backdrop",
  confirmWhenDirty = true,
}: {
  children: ReactNode;
  onClose: () => void;
  className?: string;
  confirmWhenDirty?: boolean;
}) {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const stackTokenRef = useRef({});
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const [dirty, setDirty] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Own effect: the one below re-runs (e.g. on a locale switch), which would
  // move this dialog to the top of the stack over a dialog opened above it.
  useEffect(() => {
    if (!mounted) return;
    const token = stackTokenRef.current;
    openDialogs.push(token);
    return () => {
      openDialogs.splice(openDialogs.indexOf(token), 1);
    };
  }, [mounted]);

  useEffect(() => {
    if (!mounted) return;
    lockPageScroll();
    const root = rootRef.current;
    if (!root) return unlockPageScroll;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const dialog = ensureDialogSemantics(root, t("Close"));
    const siblings = Array.from(document.body.children).filter(
      (element) => element !== root,
    ) as HTMLElement[];
    const siblingState = siblings.map((element) => ({
      element,
      ariaHidden: element.getAttribute("aria-hidden"),
      inert: (element as HTMLElement & { inert?: boolean }).inert ?? false,
    }));
    siblings.forEach((element) => {
      (element as HTMLElement & { inert?: boolean }).inert = true;
      element.setAttribute("aria-hidden", "true");
    });

    const focusTarget =
      dialog.querySelector<HTMLElement>("[data-dialog-initial-focus]") ??
      dialog.querySelector<HTMLElement>(
        "h1, h2, h3, input, select, textarea, button",
      );
    if (focusTarget) {
      if (!focusTarget.matches(focusableSelector)) {
        focusTarget.setAttribute("tabindex", "-1");
      }
      window.requestAnimationFrame(() => focusTarget.focus());
    }

    return () => {
      siblingState.forEach(({ element, ariaHidden, inert }) => {
        (element as HTMLElement & { inert?: boolean }).inert = inert;
        if (ariaHidden === null) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", ariaHidden);
      });
      unlockPageScroll();
      window.requestAnimationFrame(() => previousFocusRef.current?.focus());
    };
  }, [mounted, t]);

  useEffect(() => {
    if (!mounted || !confirming) return;
    const confirmation =
      rootRef.current?.querySelector<HTMLElement>(".dialog-confirm");
    const target = confirmation?.querySelector<HTMLElement>("button");
    window.requestAnimationFrame(() => target?.focus());
  }, [confirming, mounted]);

  useEffect(() => {
    if (!mounted) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (openDialogs.at(-1) !== stackTokenRef.current) return;
      if (confirming) setConfirming(false);
      else if (dirty && confirmWhenDirty) setConfirming(true);
      else onClose();
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [confirmWhenDirty, confirming, dirty, mounted, onClose]);

  function requestClose() {
    if (dirty && confirmWhenDirty) setConfirming(true);
    else onClose();
  }

  if (!mounted) return null;

  return createPortal(
    <div
      ref={rootRef}
      className={className}
      role="presentation"
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const scope = confirming
          ? rootRef.current?.querySelector<HTMLElement>(".dialog-confirm")
          : (rootRef.current?.querySelector<HTMLElement>(
              '[role="dialog"], [role="alertdialog"], .dialog',
            ) ??
            (rootRef.current?.firstElementChild instanceof HTMLElement
              ? rootRef.current.firstElementChild
              : undefined));
        if (!scope) return;
        const items = focusableElements(scope);
        if (items.length === 0) {
          event.preventDefault();
          scope.focus();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
      onInputCapture={() => setDirty(true)}
      onChangeCapture={() => setDirty(true)}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      {children}
      {confirming && (
        <div className="dialog-confirm-layer" role="presentation">
          <section
            className="dialog-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="discard-dialog-title"
          >
            <span>
              <AlertTriangle size={21} />
            </span>
            <h3 id="discard-dialog-title">{t("Discard unsaved changes?")}</h3>
            <p>{t("The information you entered will not be saved.")}</p>
            <div>
              <Button
                variant="ghost"
                type="button"
                onClick={() => setConfirming(false)}
              >
                {t("Continue editing")}
              </Button>
              <Button variant="danger" type="button" onClick={onClose}>
                {t("Discard and close")}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>,
    document.body,
  );
}
