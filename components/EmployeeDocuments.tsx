"use client";

import { FormEvent, useState } from "react";
import {
  Download,
  Eye,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Lock,
  Pencil,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { CountBadge } from "@/components/ui/CountBadge";
import { CollapsibleSection } from "@/components/ui/CollapsibleSection";
import { FileField } from "@/components/ui/FileField";
import { FilePreviewDialog } from "@/components/ui/FilePreviewDialog";
import { Button } from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import {
  DialogActions,
  DialogBackdrop,
  DialogBody,
  DialogHeader,
} from "@/components/ui/Dialog";

type DocumentRow = {
  id: string;
  category: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
  uploadedByEmail: string;
  folderId: number | null;
  visibility: string;
  createdAt: string;
};

type FolderRow = {
  id: number;
  employeeId: number;
  name: string;
  visibility: string;
  createdByEmail: string;
  createdAt: string;
};

export function EmployeeDocuments({
  employeeId,
  initialDocuments,
  initialFolders,
  canUpload,
  canDelete,
  canManageFolders,
}: {
  employeeId: number;
  initialDocuments: DocumentRow[];
  initialFolders: FolderRow[];
  canUpload: boolean;
  canDelete: boolean;
  canManageFolders: boolean;
}) {
  const { locale, t } = useI18n();
  const [documents, setDocuments] = useState(initialDocuments);
  const [folders, setFolders] = useState(initialFolders);
  const [busy, setBusy] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderRow | null>(null);
  // Edit dialog: HR-only folder about to become visible to the employee.
  const [widensAccess, setWidensAccess] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [moving, setMoving] = useState<DocumentRow | null>(null);
  const [previewing, setPreviewing] = useState<DocumentRow | null>(null);
  const [error, setError] = useState("");

  function folderDisplayName(
    folder: Pick<FolderRow, "name" | "createdByEmail">,
  ) {
    if (folder.createdByEmail !== "system@incora.local") return folder.name;
    if (folder.name === "Employee documents") return t("Employee documents");
    if (folder.name === "HR private") return t("HR private");
    return folder.name;
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const response = await fetch(`/api/employees/${employeeId}/documents`, {
      method: "POST",
      body: new FormData(form),
    });
    const result = (await response.json()) as {
      error?: string;
      file?: DocumentRow;
    };
    if (!response.ok || !result.file) {
      setError(t(result.error ?? "Could not upload this document."));
      setBusy(false);
      return;
    }
    setDocuments((items) => [result.file!, ...items]);
    setUploadOpen(false);
    setBusy(false);
  }

  function closeFolderDialog() {
    setFolderOpen(false);
    setEditingFolder(null);
    setWidensAccess(false);
  }

  async function saveFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const response = await fetch(
      editingFolder
        ? `/api/employees/${employeeId}/documents/folders/${editingFolder.id}`
        : `/api/employees/${employeeId}/documents`,
      {
        method: editingFolder ? "PATCH" : "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      },
    );
    const result = (await response.json()) as {
      error?: string;
      folder?: FolderRow;
    };
    if (!response.ok || !result.folder) {
      setError(
        result.error ??
          t(
            editingFolder
              ? "Could not save the folder."
              : "Could not create the folder.",
          ),
      );
    } else {
      const saved = result.folder;
      if (editingFolder) {
        setFolders((items) =>
          items.map((item) => (item.id === saved.id ? saved : item)),
        );
        // The server moves the folder's files to its new access level too.
        setDocuments((items) =>
          items.map((item) =>
            item.folderId === saved.id
              ? { ...item, visibility: saved.visibility }
              : item,
          ),
        );
      } else {
        setFolders((items) => [...items, saved]);
      }
      closeFolderDialog();
    }
    setBusy(false);
  }

  async function move(fileId: string, folderId: number) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/employees/${employeeId}/documents`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fileId, folderId }),
    });
    const result = (await response.json()) as {
      error?: string;
      file?: DocumentRow;
    };
    if (!response.ok || !result.file) {
      setError(t(result.error ?? "Could not move this document."));
      setBusy(false);
      return false;
    }
    setDocuments((items) =>
      items.map((item) => (item.id === fileId ? result.file! : item)),
    );
    setBusy(false);
    return true;
  }

  async function remove(id: string) {
    setError("");
    const response = await fetch(`/api/files/${id}`, { method: "DELETE" });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(t(result.error ?? "Could not delete this document."));
      return;
    }
    setDocuments((items) => items.filter((item) => item.id !== id));
  }

  async function removeFolder(folder: FolderRow) {
    setError("");
    const response = await fetch(
      `/api/employees/${employeeId}/documents/folders/${folder.id}`,
      { method: "DELETE" },
    );
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(t(result.error ?? "Could not delete the folder."));
      return;
    }
    setFolders((items) => items.filter((item) => item.id !== folder.id));
  }

  const groups = [
    ...folders.map((folder) => ({
      ...folder,
      documents: documents.filter(
        (document) => document.folderId === folder.id,
      ),
    })),
    ...(documents.some((document) => document.folderId === null)
      ? [
          {
            id: 0,
            employeeId,
            name: t("Unfiled"),
            visibility: "employee_hr",
            createdByEmail: "",
            createdAt: "",
            documents: documents.filter(
              (document) => document.folderId === null,
            ),
          },
        ]
      : []),
  ];

  return (
    <Card
      className="span-profile-grid"
      id="documents"
      title={t("Documents")}
      icon={<FileText />}
      actions={
        <>
          {canUpload && folders.length > 0 && (
            <Button
              variant="icon"
              type="button"
              aria-label={t("Upload file")}
              tooltip={t("Upload file")}
              onClick={() => {
                setError("");
                setUploadOpen(true);
              }}
            >
              <Upload size={16} />
            </Button>
          )}
          {canManageFolders && (
            <Button
              variant="icon"
              type="button"
              aria-label={t("New folder")}
              tooltip={t("New folder")}
              onClick={() => {
                setError("");
                setFolderOpen(true);
              }}
            >
              <FolderPlus size={16} />
            </Button>
          )}
        </>
      }
    >
      {folderOpen && (
        <DialogBackdrop onClose={closeFolderDialog}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="document-folder-dialog-title"
          >
            <DialogHeader
              title={t(editingFolder ? "Edit folder" : "New folder")}
              titleId="document-folder-dialog-title"
              onClose={closeFolderDialog}
            />
            <form className="dialog-form" onSubmit={saveFolder}>
              <DialogBody className="form-grid">
                <Field label={t("Folder name")}>
                  <input
                    name="name"
                    maxLength={80}
                    defaultValue={editingFolder?.name ?? ""}
                    autoFocus
                    required
                  />
                </Field>
                <Field label={t("Access")}>
                  <select
                    name="visibility"
                    defaultValue={editingFolder?.visibility ?? "employee_hr"}
                    onChange={(event) =>
                      setWidensAccess(
                        editingFolder?.visibility === "hr_only" &&
                          event.target.value === "employee_hr",
                      )
                    }
                  >
                    <option value="employee_hr">{t("Employee and HR")}</option>
                    <option value="hr_only">{t("HR only")}</option>
                  </select>
                </Field>
                {widensAccess && (
                  <p
                    className="span-two m-0 rounded-[var(--radius-md)] bg-(--incora-yellow-light) px-3 py-2 text-(length:--text-sm)"
                    role="status"
                  >
                    {t("The employee will see every document in this folder.")}
                  </p>
                )}
                {error && (
                  <FormError className="span-two">{t(error)}</FormError>
                )}
              </DialogBody>
              <DialogActions>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={closeFolderDialog}
                >
                  {t("Cancel")}
                </Button>
                <Button variant="primary" disabled={busy}>
                  {t(editingFolder ? "Save" : "Create folder")}
                </Button>
              </DialogActions>
            </form>
          </div>
        </DialogBackdrop>
      )}

      {uploadOpen && (
        <DialogBackdrop onClose={() => setUploadOpen(false)}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="document-upload-dialog-title"
          >
            <DialogHeader
              title={t("Upload file")}
              titleId="document-upload-dialog-title"
              onClose={() => setUploadOpen(false)}
            />
            <form className="dialog-form" onSubmit={upload}>
              <DialogBody className="form-grid">
                <Field label={t("Folder")}>
                  <select
                    name="folderId"
                    defaultValue={folders[0]?.id}
                    required
                  >
                    {folders.map((folder) => (
                      <option value={folder.id} key={folder.id}>
                        {folderDisplayName(folder)} ·{" "}
                        {t(
                          folder.visibility === "hr_only"
                            ? "HR only"
                            : "Employee and HR",
                        )}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Category")}>
                  <select name="category" defaultValue="other">
                    <option value="contract">{t("Contract")}</option>
                    <option value="identity">{t("Identity")}</option>
                    <option value="tax">{t("Tax")}</option>
                    <option value="policy">{t("Policy")}</option>
                    <option value="other">{t("Other")}</option>
                  </select>
                </Field>
                <div className="span-two">
                  <FileField name="file" label={t("File")} required />
                </div>
                <p className="muted span-two">
                  {t("PDF, DOCX, JPEG, PNG or WebP · maximum 10 MB.")}
                </p>
                {error && (
                  <FormError className="span-two">{t(error)}</FormError>
                )}
              </DialogBody>
              <DialogActions>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setUploadOpen(false)}
                >
                  {t("Cancel")}
                </Button>
                <Button variant="primary" disabled={busy}>
                  <Upload size={16} /> {busy ? t("Uploading…") : t("Upload")}
                </Button>
              </DialogActions>
            </form>
          </div>
        </DialogBackdrop>
      )}
      {canUpload && folders.length === 0 && (
        <p className="m-0 text-(length:--text-xs) text-muted">
          {t("Create a folder before uploading the first document.")}
        </p>
      )}
      {error && !folderOpen && !uploadOpen && !moving && (
        <FormError>{t(error)}</FormError>
      )}

      <div className="mt-2 grid gap-3">
        {groups.map((folder) => (
          <CollapsibleSection
            // Remounts when the folder stops or starts being empty, so defaultOpen
            // applies again: a first upload opens a collapsed empty folder.
            key={`${folder.id}:${folder.documents.length > 0}`}
            defaultOpen={folder.documents.length > 0}
            icon={<Folder />}
            title={folderDisplayName(folder)}
            meta={
              <CountBadge variant="soft" className="font-medium!">
                {folder.documents.length}
              </CountBadge>
            }
            badge={
              folder.visibility === "hr_only" ? (
                <Chip>
                  <Lock size={14} aria-hidden /> {t("Visible to HR only")}
                </Chip>
              ) : (
                <Chip tone="info">
                  <Users size={14} aria-hidden />{" "}
                  {t("Visible to the employee and HR")}
                </Chip>
              )
            }
            actions={
              canManageFolders && folder.id !== 0 ? (
                <ActionMenu
                  actions={[
                    {
                      icon: Pencil,
                      label: t("Edit folder"),
                      onClick: () => {
                        setError("");
                        setEditingFolder(folder);
                        setFolderOpen(true);
                      },
                    },
                    {
                      icon: Trash2,
                      label: t("Delete folder"),
                      danger: true,
                      disabled: folder.documents.length > 0,
                      hint:
                        folder.documents.length > 0
                          ? t(
                              "Move or delete the documents in this folder first.",
                            )
                          : undefined,
                      confirmText: t("Delete the folder “{name}”?").replace(
                        "{name}",
                        folderDisplayName(folder),
                      ),
                      onClick: () => void removeFolder(folder),
                    },
                  ]}
                />
              ) : undefined
            }
          >
            {folder.documents.map((document) => (
              <div
                className="flex items-center gap-3 border-b border-neutral-bg py-3 last:border-b-0"
                key={document.id}
              >
                <FileText
                  size={20}
                  className="shrink-0 text-muted"
                  aria-hidden
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <strong className="truncate font-medium">
                    {document.originalName}
                  </strong>
                  <small className="text-muted">
                    {formatDate(document.createdAt, locale)} ·{" "}
                    {formatBytes(document.sizeBytes)}
                  </small>
                </span>
                <LinkButton
                  native
                  variant="icon"
                  href={`/api/files/${document.id}`}
                  aria-label={`${t("Download")} ${document.originalName}`}
                  tooltip={t("Download")}
                >
                  <Download size={17} />
                </LinkButton>
                <ActionMenu
                  actions={[
                    {
                      icon: Eye,
                      label: t("Preview"),
                      onClick: () => setPreviewing(document),
                    },
                    ...(canManageFolders && folders.length > 1
                      ? [
                          {
                            icon: FolderInput,
                            label: t("Move to folder"),
                            onClick: () => {
                              setError("");
                              setMoving(document);
                            },
                          },
                        ]
                      : []),
                    ...(canDelete
                      ? [
                          {
                            icon: Trash2,
                            label: t("Delete"),
                            danger: true,
                            confirmText: t(
                              "Delete the document “{name}”?",
                            ).replace("{name}", document.originalName),
                            onClick: () => void remove(document.id),
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            ))}
            {folder.documents.length === 0 && (
              <p className="muted m-0 text-center">
                {t("No documents in this folder.")}
              </p>
            )}
          </CollapsibleSection>
        ))}
        {groups.length === 0 && (
          <EmptyState icon={Folder}>{t("No document folders yet.")}</EmptyState>
        )}
      </div>
      {previewing && (
        <FilePreviewDialog
          fileId={previewing.id}
          name={previewing.originalName}
          contentType={previewing.contentType}
          onClose={() => setPreviewing(null)}
        />
      )}
      {moving && (
        <DialogBackdrop onClose={() => setMoving(null)}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="document-move-dialog-title"
          >
            <DialogHeader
              title={t("Move to folder")}
              titleId="document-move-dialog-title"
              onClose={() => setMoving(null)}
            />
            <form
              className="dialog-form"
              onSubmit={async (event) => {
                event.preventDefault();
                const folderId = Number(
                  new FormData(event.currentTarget).get("folderId"),
                );
                if (await move(moving.id, folderId)) setMoving(null);
              }}
            >
              <DialogBody className="form-grid">
                <Field label={t("Folder")} className="span-two">
                  <select
                    name="folderId"
                    defaultValue={moving.folderId ?? folders[0]?.id}
                    required
                  >
                    {folders.map((option) => (
                      <option value={option.id} key={option.id}>
                        {folderDisplayName(option)}
                      </option>
                    ))}
                  </select>
                </Field>
                {error && (
                  <FormError className="span-two">{t(error)}</FormError>
                )}
              </DialogBody>
              <DialogActions>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setMoving(null)}
                >
                  {t("Cancel")}
                </Button>
                <Button variant="primary" disabled={busy}>
                  {t("Move")}
                </Button>
              </DialogActions>
            </form>
          </div>
        </DialogBackdrop>
      )}
    </Card>
  );
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}
