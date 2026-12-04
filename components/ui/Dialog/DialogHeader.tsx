"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "../Button";

export type DialogHeaderProps = {
  title: ReactNode;
  /** Id of the title, for `aria-labelledby` on the dialog. */
  titleId?: string;
  /** Small label above the title. */
  eyebrow?: ReactNode;
  /** Shown before the title, for example a `.dialog-icon` badge. */
  icon?: ReactNode;
  /** Close button handler; without it the header has no close button. */
  onClose?: () => void;
  /** Muted line under the title. */
  description?: ReactNode;
};

/** Shows 0 as a value; plain `&&` would print a bare 0 outside the tag. */
function hasContent(node: ReactNode) {
  return node != null && node !== false && node !== "";
}

/** Dialog title row with an optional eyebrow and the close button. */
export function DialogHeader({
  title,
  titleId,
  eyebrow,
  icon,
  onClose,
  description,
}: DialogHeaderProps) {
  const { t } = useI18n();
  return (
    <div className="dialog-header">
      <div>
        {icon}
        {hasContent(eyebrow) && <p className="eyebrow">{eyebrow}</p>}
        <h2 id={titleId}>{title}</h2>
        {hasContent(description) && (
          <p className="dialog-header-description">{description}</p>
        )}
      </div>
      {onClose && (
        <Button
          type="button"
          variant="icon"
          onClick={onClose}
          aria-label={t("Close")}
        >
          <X size={18} />
        </Button>
      )}
    </div>
  );
}
