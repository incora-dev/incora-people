"use client";

import { useCallback, useState, type FormEvent } from "react";
import {
  CalendarDays,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Pencil,
  RefreshCw,
  Trash2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Card } from "@/components/ui/Card";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Checkbox } from "@/components/ui/Checkbox";
import {
  DialogActions,
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import { DateField } from "@/components/ui/DateField";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Field } from "@/components/ui/Field";
import { FileField } from "@/components/ui/FileField";
import { FormError } from "@/components/ui/FormError";
import { useI18n } from "@/components/LocaleProvider";
import type {
  AdditionalCompensationType,
  CompensationListItem,
} from "@/modules/compensation/contracts";
import { Tooltip } from "@/components/ui/Tooltip";

type RevealedAmount = { amountCents: number; currency: string };

/** Sections of the additional tab, in order; labels are translation keys. */
const ADDITIONAL_TYPES: {
  value: AdditionalCompensationType;
  title: string;
  option: string;
  icon: LucideIcon;
}[] = [
  {
    value: "one_time",
    title: "One-time payment type",
    option: "One-time",
    icon: Wallet,
  },
  {
    value: "recurring_fixed",
    title: "Recurring fixed payment type",
    option: "Recurring fixed",
    icon: CalendarDays,
  },
  {
    value: "recurring_variable",
    title: "Recurring variable payment type",
    option: "Recurring variable",
    icon: RefreshCw,
  },
];

export function EmployeeCompensation({
  employeeId,
  initialItems,
  canEdit,
}: {
  employeeId: number;
  initialItems: CompensationListItem[];
  canEdit: boolean;
}) {
  const { t, locale } = useI18n();
  const [items, setItems] = useState(initialItems);
  const [kind, setKind] = useState<"base" | "additional">("base");
  const [revealed, setRevealed] = useState<Record<number, RevealedAmount>>({});
  const [dialogOpen, setDialogOpen] = useState(false);
  // Type preset by the section's "+" for a new additional record.
  const [newType, setNewType] =
    useState<AdditionalCompensationType>("one_time");
  const [editingItem, setEditingItem] = useState<CompensationListItem | null>(
    null,
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Calls this employee's reveal endpoint, so it is rebuilt with employeeId.
  const reveal = useCallback(
    async (id: number) => {
      if (revealed[id]) {
        setRevealed((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
        return;
      }
      try {
        const response = await fetch(
          `/api/employees/${employeeId}/compensations/${id}/reveal`,
          { method: "POST" },
        );
        const result = (await response.json().catch(() => ({}))) as Partial<
          RevealedAmount & { error: string }
        >;
        if (response.ok && result.currency)
          setRevealed((current) => ({
            ...current,
            [id]: result as RevealedAmount,
          }));
        else setError(t(result.error ?? "Could not reveal compensation."));
      } catch {
        setError(t("Could not reveal compensation."));
      }
    },
    [employeeId, revealed, t],
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const dialogKind = editingItem?.kind ?? kind;
    form.set("kind", dialogKind);
    if (editingItem) {
      const removeIds = form.getAll("removeAttachmentIds").map(String);
      form.delete("removeAttachmentIds");
      form.set("removeAttachmentIds", JSON.stringify(removeIds));
    }
    let response: Response;
    let result: {
      items?: CompensationListItem[];
      error?: string;
      attachmentCleanupPending?: boolean;
    } = {};
    try {
      response = await fetch(
        editingItem
          ? `/api/employees/${employeeId}/compensations/${editingItem.id}`
          : `/api/employees/${employeeId}/compensations`,
        {
          method: editingItem ? "PATCH" : "POST",
          body: form,
        },
      );
      // An empty or non-JSON reply (e.g. a crash) becomes a generic error.
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      setError(t("Could not save compensation."));
      return;
    }
    if (!response.ok || !result.items) {
      setError(t(result.error ?? "Could not save compensation."));
      return;
    }
    setItems(result.items);
    if (result.attachmentCleanupPending)
      setNotice(
        t("Private attachment cleanup is pending; access remains restricted."),
      );
    setRevealed({});
    setEditingItem(null);
    setDialogOpen(false);
  }

  // Runs after DataTable's danger confirmation.
  async function deleteItem(deletingItem: CompensationListItem) {
    setError("");
    setNotice("");
    let response: Response;
    let result: {
      items?: CompensationListItem[];
      error?: string;
      attachmentCleanupPending?: boolean;
    } = {};
    try {
      response = await fetch(
        `/api/employees/${employeeId}/compensations/${deletingItem.id}`,
        { method: "DELETE" },
      );
      result = (await response.json().catch(() => ({}))) as typeof result;
    } catch {
      // Network failure: show the error instead of failing silently.
      setError(t("Could not delete compensation."));
      return;
    }
    if (!response.ok || !result.items) {
      setError(t(result.error ?? "Could not delete compensation."));
      return;
    }
    setItems(result.items);
    if (result.attachmentCleanupPending)
      setNotice(
        t("Private attachment cleanup is pending; access remains restricted."),
      );
    setRevealed((current) => {
      const next = { ...current };
      delete next[deletingItem.id];
      return next;
    });
  }

  function openNew(
    nextKind: "base" | "additional",
    type: AdditionalCompensationType = "one_time",
  ) {
    setKind(nextKind);
    setNewType(type);
    setEditingItem(null);
    setError("");
    setDialogOpen(true);
  }

  // Amounts are not part of the list: they arrive only through reveal, so
  // the Amount column cannot sort.
  const columns: DataTableColumn<CompensationListItem>[] = [
    ...(kind === "additional"
      ? [
          {
            key: "name",
            header: "Name",
            minWidth: 110,
            // Sorts by what the cell shows, "Not provided" included.
            sortValue: (item: CompensationListItem) =>
              item.label || t("Not provided"),
            cell: (item: CompensationListItem) =>
              item.label || t("Not provided"),
          },
        ]
      : []),
    {
      key: "effectiveFrom",
      header: "Effective from",
      minWidth: 120,
      // Equal shares spread the columns over the width; the fixed ⋯ column
      // turns off DataTable's default first-column grow.
      grow: 1,
      sortValue: (item) => item.effectiveFrom,
      cell: (item) => (
        <span className="inline-flex items-center gap-2">
          {formatDate(item.effectiveFrom, locale)}
          {item.isCurrent && (
            <Tooltip text={t("Current")}>
              <span className="size-2 rounded-full bg-success-text">
                <span className="sr-only">{t("Current")}</span>
              </span>
            </Tooltip>
          )}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      minWidth: 120,
      grow: 1,
      cell: (item) => {
        const visibleAmount = revealed[item.id];
        return (
          <span className="inline-flex items-center gap-2">
            {visibleAmount
              ? new Intl.NumberFormat(locale === "uk" ? "uk-UA" : "en-US", {
                  style: "currency",
                  currency: visibleAmount.currency,
                }).format(visibleAmount.amountCents / 100)
              : "****"}
            <Button
              type="button"
              variant="icon"
              aria-label={t(visibleAmount ? "Hide amount" : "Reveal amount")}
              onClick={() => void reveal(item.id)}
            >
              {visibleAmount ? <EyeOff size={16} /> : <Eye size={16} />}
            </Button>
          </span>
        );
      },
    },
    {
      key: "period",
      header: "Period",
      minWidth: 80,
      grow: 1,
      sortValue: (item) => t(item.period),
      cell: (item) => t(item.period),
    },
    ...(canEdit
      ? [
          {
            key: "actions",
            header: "",
            width: "52px",
            align: "end" as const,
            cell: (item: CompensationListItem) => (
              <ActionMenu
                actions={[
                  {
                    icon: Pencil,
                    label: t("Edit compensation"),
                    onClick: () => {
                      setKind(item.kind);
                      setEditingItem(item);
                      setError("");
                      setDialogOpen(true);
                    },
                  },
                  {
                    icon: Trash2,
                    label: t("Delete"),
                    confirmTitle: t("Delete compensation"),
                    danger: true,
                    confirmText: t(
                      "Delete this compensation record and its attachments?",
                    ),
                    onClick: () => void deleteItem(item),
                  },
                ]}
              />
            ),
          },
        ]
      : []),
  ];

  const table = (rows: CompensationListItem[], label: string) => (
    <DataTable
      rows={rows}
      rowKey={(item) => item.id}
      columns={columns}
      ariaLabel={label}
      pageSize={false}
      empty={{ text: t("Nothing found") }}
    />
  );

  return (
    <Card
      title={t("Compensation")}
      icon={<Layers />}
      actions={
        canEdit ? (
          <ActionMenu
            ariaLabel={t("Add")}
            label={
              <>
                <Plus size={16} /> {t("Add")}
              </>
            }
            actions={[
              {
                icon: Plus,
                label: t("Base compensation"),
                onClick: () => openNew("base"),
              },
              {
                icon: Plus,
                label: t("Additional compensation"),
                onClick: () => openNew("additional"),
              },
            ]}
          />
        ) : undefined
      }
    >
      <SegmentedControl
        className="justify-self-start"
        ariaLabel={t("Compensation type")}
        value={kind}
        onChange={setKind}
        options={[
          { value: "base", label: t("Base compensation") },
          { value: "additional", label: t("Additional compensation") },
        ]}
      />
      {kind === "base" ? (
        table(
          items.filter((item) => item.kind === "base"),
          t("Base compensation"),
        )
      ) : (
        <div className="grid">
          {ADDITIONAL_TYPES.map(({ value, title, icon: Icon }) => {
            const rows = items.filter(
              (item) =>
                item.kind === "additional" &&
                (item.additionalType ?? "one_time") === value,
            );
            return (
              <section
                key={value}
                className="flex items-start gap-3 border-b border-neutral-bg py-3 last:border-b-0"
              >
                <Icon size={20} className="mt-0.5 shrink-0" aria-hidden />
                <div className="grid min-w-0 flex-1 gap-1">
                  <h3 className="m-0! text-(length:--text-sm)! font-semibold">
                    {t(title)}
                  </h3>
                  {rows.length ? (
                    table(rows, t(title))
                  ) : (
                    <EmptyState className="justify-start! p-0! text-(length:--text-sm)!">
                      {t("Nothing found")}
                    </EmptyState>
                  )}
                </div>
                {canEdit && (
                  <Button
                    type="button"
                    variant="icon"
                    aria-label={`${t("Add")}: ${t(title)}`}
                    tooltip={t("Add")}
                    onClick={() => openNew("additional", value)}
                  >
                    <Plus size={16} />
                  </Button>
                )}
              </section>
            );
          })}
        </div>
      )}
      {error && !dialogOpen && <FormError>{t(error)}</FormError>}
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      {dialogOpen && (
        <DialogBackdrop
          onClose={() => {
            setDialogOpen(false);
            setEditingItem(null);
          }}
        >
          <div
            className="dialog w-[min(760px,calc(100vw-32px))]! max-h-[min(88vh,850px)]!"
            role="dialog"
            aria-modal="true"
            aria-labelledby="compensation-dialog-title"
          >
            <DialogHeader
              title={t(
                editingItem
                  ? "Edit compensation"
                  : kind === "base"
                    ? "Add base compensation"
                    : "Add additional compensation",
              )}
              titleId="compensation-dialog-title"
              onClose={() => {
                setDialogOpen(false);
                setEditingItem(null);
              }}
            />
            <form className="dialog-form" onSubmit={save}>
              <DialogBody className="form-grid">
                {editingItem ? (
                  <>
                    <input type="hidden" name="kind" value={editingItem.kind} />
                    <Field label={t("Kind")} className="span-two">
                      <input
                        value={t(
                          editingItem.kind === "base"
                            ? "Base compensation"
                            : "Additional compensation",
                        )}
                        readOnly
                      />
                    </Field>
                  </>
                ) : (
                  kind === "additional" && (
                    <Field label={t("Name")} className="span-two">
                      <input name="label" maxLength={120} />
                    </Field>
                  )
                )}
                {editingItem?.kind === "additional" && (
                  <Field label={t("Name")} className="span-two">
                    <input
                      name="label"
                      maxLength={120}
                      defaultValue={editingItem.label ?? ""}
                    />
                  </Field>
                )}
                {(editingItem?.kind ?? kind) === "additional" && (
                  <Field label={t("Payment type")} className="span-two">
                    <select
                      name="additionalType"
                      defaultValue={
                        editingItem
                          ? (editingItem.additionalType ?? "one_time")
                          : newType
                      }
                    >
                      {ADDITIONAL_TYPES.map(({ value, option }) => (
                        <option key={value} value={value}>
                          {t(option)}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <DateField
                  name="effectiveFrom"
                  label={t("Effective from")}
                  value={editingItem?.effectiveFrom ?? ""}
                  required
                />
                <div className="span-two grid min-w-0 grid-cols-3 gap-[15px] max-[760px]:grid-cols-1 [&>label]:min-w-0">
                  <Field label={t("Amount")}>
                    <input
                      name="amount"
                      type="number"
                      min="0"
                      step="0.01"
                      required={!editingItem}
                      placeholder={
                        editingItem
                          ? t("Leave blank to keep current")
                          : undefined
                      }
                    />
                  </Field>
                  <Field label={t("Currency")}>
                    <select
                      name="currency"
                      defaultValue={editingItem?.currency ?? "UAH"}
                    >
                      <option>USD</option>
                      <option>EUR</option>
                      <option>UAH</option>
                    </select>
                  </Field>
                  <Field label={t("Period")}>
                    <select
                      name="period"
                      defaultValue={editingItem?.period ?? "month"}
                    >
                      {["year", "month", "week", "day", "hour"].map((value) => (
                        <option key={value} value={value}>
                          {t(value)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                {editingItem && (
                  <p className="muted span-two">
                    {t("Leave blank to keep the current amount.")}
                  </p>
                )}
                <Field label={t("Payment schedule")} className="span-two">
                  <select
                    name="paymentSchedule"
                    defaultValue={editingItem?.paymentSchedule ?? "monthly"}
                  >
                    <option value="weekly">{t("Weekly")}</option>
                    <option value="monthly">{t("Monthly")}</option>
                    <option value="quarterly">{t("Quarterly")}</option>
                  </select>
                </Field>
                <Field label={t("Comment")} className="span-two">
                  <textarea
                    name="comment"
                    rows={3}
                    maxLength={2000}
                    defaultValue={editingItem?.comment ?? ""}
                  />
                </Field>
                {editingItem?.attachments.length ? (
                  <fieldset className="span-two grid min-w-0 gap-2 rounded-[var(--radius-md)] border border-neutral-bg p-3 [&_label]:min-w-0 [&_label]:wrap-anywhere">
                    <legend>{t("Current attachments")}</legend>
                    {editingItem.attachments.map((attachment) => (
                      <Checkbox
                        key={attachment.id}
                        name="removeAttachmentIds"
                        value={attachment.id}
                      >
                        <span>
                          {t("Remove")}: {attachment.name}
                        </span>
                      </Checkbox>
                    ))}
                  </fieldset>
                ) : null}
                <div className="span-two">
                  <FileField
                    name="files"
                    multiple
                    label={t("Attachments")}
                    hint={t("PDF, DOCX, JPEG, PNG or WebP · maximum 10 MB.")}
                  />
                </div>
                {error && (
                  <FormError className="span-two">{t(error)}</FormError>
                )}
              </DialogBody>
              <DialogActions>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setDialogOpen(false);
                    setEditingItem(null);
                  }}
                >
                  {t("Cancel")}
                </Button>
                <Button variant="primary">{t("Save")}</Button>
              </DialogActions>
            </form>
          </div>
        </DialogBackdrop>
      )}
    </Card>
  );
}

function formatDate(value: string, locale: "uk" | "en") {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}
