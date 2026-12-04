"use client";

import { useState } from "react";
import { Download, Eye, X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DialogBackdrop } from "@/components/ui/DialogBackdrop/DialogBackdrop";
import { Button } from "@/components/ui/Button/Button";
import { LinkButton } from "@/components/ui/LinkButton/LinkButton";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";

export function FilePreviewDialog({
  fileId,
  name,
  contentType,
  compact = true,
}: {
  fileId: string;
  name: string;
  contentType: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const previewUrl = `/api/files/${fileId}?preview=1`;
  const canPreview =
    contentType.startsWith("image/") || contentType === "application/pdf";

  return (
    <>
      <Button
        variant={compact ? "icon" : "ghost"}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${t("Preview")} ${name}`}
      >
        <Eye size={compact ? 17 : 15} />
        {!compact && t("Preview")}
      </Button>
      {open && (
        <DialogBackdrop onClose={() => setOpen(false)}>
          <section
            className="file-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`${t("Preview")} ${name}`}
          >
            <header>
              <strong>{name}</strong>
              <span>
                <LinkButton
                  native
                  variant="ghost"
                  className="compact-button"
                  href={`/api/files/${fileId}`}
                >
                  <Download size={15} /> {t("Download")}
                </LinkButton>
                <Button
                  variant="icon"
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={t("Close")}
                >
                  <X size={18} />
                </Button>
              </span>
            </header>
            <div className="file-preview-body">
              {contentType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt={name} />
              ) : contentType === "application/pdf" ? (
                <iframe src={previewUrl} title={name} />
              ) : (
                <EmptyState>
                  {t("Preview is unavailable for this file type.")}
                </EmptyState>
              )}
            </div>
            {!canPreview && (
              <p className="muted">
                {t("Download the file to open it in a compatible app.")}
              </p>
            )}
          </section>
        </DialogBackdrop>
      )}
    </>
  );
}
