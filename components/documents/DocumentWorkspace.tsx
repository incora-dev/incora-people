"use client";
import { FormEvent, useState } from "react";
import { Download, FileText, Folder, Plus, Upload } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DialogBackdrop } from "@/components/ui/DialogBackdrop/DialogBackdrop";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog/FilePreviewDialog";
import { Button } from "@/components/ui/Button/Button";
import { LinkButton } from "@/components/ui/LinkButton/LinkButton";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { Field } from "@/components/ui/Field/Field";
import { FormError } from "@/components/ui/FormError/FormError";
type FolderRow = { id: number; name: string; description: string };
type DocumentRow = {
  id: number;
  folderId: number;
  title: string;
  fileId: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
};
export function DocumentWorkspace({
  folders: initialFolders,
  documents: initialDocuments,
  canManage,
  readOnlyPreview = false,
}: {
  folders: FolderRow[];
  documents: DocumentRow[];
  canManage: boolean;
  readOnlyPreview?: boolean;
}) {
  const { t } = useI18n();
  const [folders, setFolders] = useState(initialFolders);
  const [documents, setDocuments] = useState(initialDocuments);
  const [open, setOpen] = useState<"folder" | "upload" | null>(null);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const response = await fetch(
      "/api/documents",
      open === "upload"
        ? { method: "POST", body: data }
        : {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(Object.fromEntries(data)),
          },
    );
    const result = (await response.json()) as {
      folder?: FolderRow;
      document?: DocumentRow;
      error?: string;
    };
    if (!response.ok)
      return setError(result.error ?? "Could not save document.");
    if (result.folder) setFolders((items) => [...items, result.folder!]);
    if (result.document) setDocuments((items) => [...items, result.document!]);
    setOpen(null);
    form.reset();
  }
  return (
    <>
      <section className="page-heading-row">
        <div>
          <p className="eyebrow">{t("Company resources")}</p>
          <h1>{t("Documents")}</h1>
          <p>{t("Shared policies, templates and company files.")}</p>
        </div>
        {canManage && !readOnlyPreview && (
          <div className="button-row">
            <Button variant="ghost" onClick={() => setOpen("folder")}>
              <Plus size={16} />
              {t("New folder")}
            </Button>
            <Button variant="primary" onClick={() => setOpen("upload")}>
              <Upload size={16} />
              {t("Upload document")}
            </Button>
          </div>
        )}
      </section>
      <section className="document-folder-grid">
        {folders.map((folder) => (
          <article className="panel document-folder" key={folder.id}>
            <div className="document-folder-title">
              <Folder size={21} />
              <div>
                <h2>{folder.name}</h2>
                <p>{folder.description}</p>
              </div>
            </div>
            {documents
              .filter((document) => document.folderId === folder.id)
              .map((document) => (
                <div key={document.id} className="company-document">
                  <FileText size={16} />
                  <span>
                    <strong>{document.title}</strong>
                    <small>{document.originalName}</small>
                  </span>
                  {!readOnlyPreview ? (
                    <>
                      <FilePreviewDialog
                        fileId={document.fileId}
                        name={document.originalName}
                        contentType={document.contentType}
                      />
                      <LinkButton
                        native
                        variant="icon"
                        href={`/api/files/${document.fileId}`}
                        aria-label={`${t("Download")} ${document.originalName}`}
                      >
                        <Download size={15} />
                      </LinkButton>
                    </>
                  ) : (
                    <span className="muted document-preview-restricted">
                      {t("File access is unavailable in employee preview.")}
                    </span>
                  )}
                </div>
              ))}
            {!documents.some((document) => document.folderId === folder.id) && (
              <EmptyState>{t("No documents in this folder.")}</EmptyState>
            )}
          </article>
        ))}
        {folders.length === 0 && (
          <EmptyState icon={Folder}>{t("No document folders yet.")}</EmptyState>
        )}
      </section>
      {open && (
        <DialogBackdrop onClose={() => setOpen(null)}>
          <form className="dialog compact-dialog form-grid" onSubmit={submit}>
            <h2>{t(open === "folder" ? "New folder" : "Upload document")}</h2>
            {open === "folder" ? (
              <>
                <Field label={t("Name")} className="span-two">
                  <input name="name" autoFocus required />
                </Field>
                <Field label={t("Description")} className="span-two">
                  <textarea name="description" rows={3} />
                </Field>
              </>
            ) : (
              <>
                <Field label={t("Folder")}>
                  <select name="folderId" required>
                    {folders.map((folder) => (
                      <option value={folder.id} key={folder.id}>
                        {folder.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Title")}>
                  <input name="title" />
                </Field>
                <Field label={t("File")} className="span-two">
                  <input
                    name="file"
                    type="file"
                    accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
                    required
                  />
                </Field>
              </>
            )}
            {error && <FormError>{t(error)}</FormError>}
            <div className="dialog-actions">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(null)}
              >
                {t("Cancel")}
              </Button>
              <Button variant="primary">{t("Save")}</Button>
            </div>
          </form>
        </DialogBackdrop>
      )}
    </>
  );
}
