"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "../Button";

export type DialogHeaderProps = {
  title: ReactNode;
  /** Id of the title, for `aria-labelledby` on the dialog. */
  titleId?: string;
  /** Shown before the title, for example a `.dialog-icon` badge. */
  icon?: ReactNode;
  /** Close button handler; without it the header has no close button. */
  onClose?: () => void;
  /** Accessible name of the close button; "Close" by default. */
  closeLabel?: string;
  /** Muted line under the title. */
  description?: ReactNode;
};

/** Shows 0 as a value; plain `&&` would print a bare 0 outside the tag. */
function hasContent(node: ReactNode) {
  return node != null && node !== false && node !== "";
}

/** Dialog title row with the close button. */
export function DialogHeader({
  title,
  titleId,
  icon,
  onClose,
  closeLabel,
  description,
}: DialogHeaderProps) {
  const { t } = useI18n();
  return (
    <div className="dialog-header">
      <div>
        {icon}
        <h2 id={titleId} className="eyebrow">
          {title}
        </h2>
        {hasContent(description) && (
          <p className="dialog-header-description">{description}</p>
        )}
      </div>
      {onClose && (
        <Button
          type="button"
          variant="icon"
          onClick={onClose}
          aria-label={closeLabel ?? t("Close")}
        >
          <X size={18} />
        </Button>
      )}
    </div>
  );
}
