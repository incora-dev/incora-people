"use client";

import { FormEvent, useState, type ReactNode } from "react";
import {
  Award,
  GraduationCap,
  Pencil,
  Phone,
  Plus,
  Puzzle,
  Trash2,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DateField } from "@/components/ui/DateField";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { Card } from "@/components/ui/Card";
import { FieldList, FieldRow } from "@/components/ui/FieldList";
import { phoneLink } from "@/components/profile/ProfileDetails";
import type { ReferenceValueDto } from "@/modules/admin/types";

export type ProfileRecord = {
  id: number;
  kind: string;
  title: string;
  subtitle: string;
  startedOn: string | null;
  endedOn: string | null;
  notes: string;
  attachmentFileId?: string | null;
  attachmentName?: string | null;
  createdByOwner: boolean;
};

const sections = [
  ["skill", "Skills"],
  ["education", "Education"],
  ["certification", "Licenses & certificates"],
  ["experience", "Experience"],
  ["emergency_contact", "Emergency contacts"],
  ["dependent", "Dependants"],
] as const;

const sectionIcon: Record<string, ReactNode> = {
  emergency_contact: <Phone />,
  skill: <Puzzle />,
  education: <GraduationCap />,
  certification: <Award />,
};

export function EmployeeProfileRecords({
  employeeId,
  initialRecords,
  canEdit,
  ownRecordsOnly = false,
  technologyOptions,
  visibleKinds,
  cardTitle,
  intro,
  actions,
  personalLayout = false,
}: {
  employeeId: number;
  initialRecords: ProfileRecord[];
  canEdit: boolean;
  /** Edit and delete only on records the employee created themselves. */
  ownRecordsOnly?: boolean;
  technologyOptions: ReferenceValueDto[];
  visibleKinds?: readonly string[];
  cardTitle?: string;
  intro?: ReactNode;
  /** More heading buttons, before the add button. */
  actions?: ReactNode;
  personalLayout?: boolean;
}) {
  const { t } = useI18n();
  const [records, setRecords] = useState(initialRecords);
  const [kind, setKind] = useState<(typeof sections)[number][0] | null>(null);
  const [editingRecord, setEditingRecord] = useState<ProfileRecord | null>(
    null,
  );

  async function remove(id: number) {
    const response = await fetch(
      `/api/employees/${employeeId}/profile-records?recordId=${id}`,
      { method: "DELETE" },
    );
    if (response.ok)
      setRecords((items) => items.filter((item) => item.id !== id));
  }

  return (
    <section
      className={`profile-record-grid span-profile-grid${personalLayout ? " profile-record-grid-personal" : ""}`}
    >
      {sections
        .filter(([sectionKind]) =>
          visibleKinds ? visibleKinds.includes(sectionKind) : true,
        )
        .map(([sectionKind, label]) => {
          const items = records.filter((record) => record.kind === sectionKind);
          return (
            <Card
              className="profile-record-card"
              key={sectionKind}
              title={t(cardTitle ?? label)}
              icon={sectionIcon[sectionKind]}
              actions={
                actions || canEdit ? (
                  <>
                    {actions}
                    {canEdit && (
                      <Button
                        type="button"
                        variant="icon"
                        onClick={() => setKind(sectionKind)}
                        aria-label={`${t("Add")} ${t(label)}`}
                        tooltip={`${t("Add")} ${t(label)}`}
                      >
                        <Plus size={16} />
                      </Button>
                    )}
                  </>
                ) : undefined
              }
            >
              {intro}
              {sectionKind === "emergency_contact" && (
                <h3 className="m-0 mt-2 text-[length:var(--text-sm)] font-medium">
                  {t("Contact people")}
                </h3>
              )}
              <div className="profile-record-list">
                {items.map((record) => (
                  <div key={record.id}>
                    <div className="profile-record-content">
                      {sectionKind === "emergency_contact" ? (
                        <FieldList>
                          <FieldRow
                            label={t("First name")}
                            value={record.title}
                          />
                          <FieldRow
                            label={t("Relationship")}
                            value={record.subtitle}
                          />
                          <FieldRow
                            label={t("Phone number")}
                            value={phoneLink(record.notes)}
                          />
                        </FieldList>
                      ) : (
                        <>
                          <strong>{record.title}</strong>
                          <small>
                            {[record.subtitle, formatPeriod(record)]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          {record.notes && <em>{record.notes}</em>}
                        </>
                      )}
                      {record.attachmentFileId && (
                        <a
                          className="profile-record-attachment"
                          href={`/api/files/${record.attachmentFileId}`}
                        >
                          {t("Open attachment")}: {record.attachmentName}
                        </a>
                      )}
                    </div>
                    {canEdit && (!ownRecordsOnly || record.createdByOwner) && (
                      <span className="profile-record-actions">
                        <button
                          onClick={() => setEditingRecord(record)}
                          aria-label={t("Edit")}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className="profile-record-delete"
                          onClick={() => void remove(record.id)}
                          aria-label={t("Delete")}
                        >
                          <Trash2 size={14} />
                        </button>
                      </span>
                    )}
                  </div>
                ))}
                {!items.length && (
                  <EmptyState>{t("No records yet.")}</EmptyState>
                )}
              </div>
            </Card>
          );
        })}
      {kind && (
        <RecordDialog
          employeeId={employeeId}
          kind={kind}
          technologyOptions={technologyOptions}
          onClose={() => setKind(null)}
          onCreated={(record) => {
            setRecords((items) => [record, ...items]);
            setKind(null);
          }}
        />
      )}
      {editingRecord && (
        <RecordDialog
          employeeId={employeeId}
          kind={editingRecord.kind}
          record={editingRecord}
          technologyOptions={technologyOptions}
          onClose={() => setEditingRecord(null)}
          onCreated={(record) => {
            setRecords((items) =>
              items.map((item) =>
                item.id === record.id ? { ...item, ...record } : item,
              ),
            );
            setEditingRecord(null);
          }}
        />
      )}
    </section>
  );
}

function RecordDialog({
  employeeId,
  kind,
  record,
  technologyOptions,
  onClose,
  onCreated,
}: {
  employeeId: number;
  kind: string;
  record?: ProfileRecord;
  technologyOptions: ReferenceValueDto[];
  onClose: () => void;
  onCreated: (record: ProfileRecord) => void;
}) {
  const { t } = useI18n();
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    data.set("kind", kind);
    const payload = Object.fromEntries(data.entries());
    const isMultipart = ["skill", "education", "certification"].includes(kind);
    if (record) data.set("recordId", String(record.id));
    const response = await fetch(
      `/api/employees/${employeeId}/profile-records`,
      {
        method: record ? "PATCH" : "POST",
        ...(isMultipart
          ? { body: data }
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ ...payload, kind, recordId: record?.id }),
            }),
      },
    );
    const result = (await response.json()) as {
      record?: ProfileRecord;
      error?: string;
    };
    if (response.ok && result.record) onCreated(result.record);
    else setError(t(result.error ?? "Could not save this record."));
  }

  // Emergency contact fields sit two per row.
  const contact = kind === "emergency_contact";
  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog compact-dialog" role="dialog" aria-modal="true">
        <DialogHeader
          title={t(record ? "Edit profile record" : "Add profile record")}
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <Field
              label={t(
                kind === "skill"
                  ? "Technology"
                  : kind === "emergency_contact"
                    ? "Contact name"
                    : "Name",
              )}
              className={contact ? undefined : "span-two"}
            >
              {kind === "skill" ? (
                <select
                  name="title"
                  required
                  autoFocus
                  defaultValue={record?.title ?? ""}
                >
                  <option value="" disabled>
                    {t("Select a technology")}
                  </option>
                  {technologyOptions
                    .filter((item) => item.kind === "technology" && item.active)
                    .map((item) => (
                      <option value={item.label} key={item.id}>
                        {item.label}
                      </option>
                    ))}
                </select>
              ) : (
                <input
                  name="title"
                  required
                  autoFocus
                  defaultValue={record?.title ?? ""}
                />
              )}
            </Field>
            <Field
              label={t(
                kind === "emergency_contact" ? "Relationship" : "Details",
              )}
              className={contact ? undefined : "span-two"}
            >
              <input name="subtitle" defaultValue={record?.subtitle ?? ""} />
            </Field>
            {["education", "certification", "experience"].includes(kind) && (
              <>
                <DateField
                  name="startedOn"
                  label={t("From")}
                  value={record?.startedOn ?? ""}
                />
                <DateField
                  name="endedOn"
                  label={t("To")}
                  value={record?.endedOn ?? ""}
                  min={record?.startedOn ?? undefined}
                />
              </>
            )}
            {kind === "emergency_contact" && (
              <Field label={t("Phone number")}>
                <input
                  name="notes"
                  type="tel"
                  defaultValue={record?.notes ?? ""}
                  required
                />
              </Field>
            )}
            {["skill", "education", "certification"].includes(kind) && (
              <Field
                label={t(
                  record?.attachmentName
                    ? "Replace attachment (optional)"
                    : "Attachment (optional)",
                )}
                className="span-two profile-record-file-picker"
              >
                <input
                  name="file"
                  type="file"
                  accept=".pdf,.docx,.jpg,.jpeg,.png,.webp"
                />
                {record?.attachmentName && (
                  <small>
                    {t("Current attachment")}: {record.attachmentName}
                  </small>
                )}
                <small>
                  {t("PDF, DOCX, JPEG, PNG or WebP · maximum 10 MB.")}
                </small>
              </Field>
            )}
            {kind !== "emergency_contact" && (
              <Field label={t("Notes")} className="span-two">
                <textarea
                  name="notes"
                  rows={3}
                  defaultValue={record?.notes ?? ""}
                />
              </Field>
            )}
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary">{t("Save")}</Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}

function formatPeriod(record: ProfileRecord) {
  if (!record.startedOn && !record.endedOn) return "";
  return `${record.startedOn ?? "…"} — ${record.endedOn ?? "present"}`;
}
