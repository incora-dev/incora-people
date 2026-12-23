"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowDownToLine,
  ArrowRightLeft,
  CalendarClock,
  Coffee,
  Copy,
  Laptop,
  Microwave,
  Monitor,
  MonitorSmartphone,
  Pencil,
  PlugZap,
  Smartphone,
  SquareCheck,
  Trash2,
  Undo2,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DateField } from "@/components/ui/DateField";
import { DialogBackdrop } from "@/components/ui/Dialog";
import {
  ConfirmActionDialog,
  type DataTableRowAction,
} from "@/components/ui/DataTable";
import {
  SearchableSelect,
  employeeSelectOptions,
  type EmployeeSelectOption,
} from "@/components/ui/SearchableSelect";
import { Button } from "@/components/ui/Button";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Avatar } from "@/components/ui/Avatar";
import { Chip } from "@/components/ui/Chip";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { AssetEditForm, type AssetOrgUnits } from "./AssetEditForm";
import { AssetQrCode } from "./AssetQrCode";
import {
  ASSET_SPEC_FIELDS,
  assetSpecFields,
} from "@/modules/inventory/asset-specs";
import { csvCell } from "@/lib/csv";
import type { AssetAssignmentRecord } from "@/modules/assets/register";
import { getDateContext } from "@/modules/shared/date";

export type AssetDetails = {
  id: number;
  name: string;
  assetTag: string;
  category: string;
  status: string;
  serialNumber: string;
  price: string;
  location: string;
  division: string;
  department: string;
  warrantyEnds: string | null;
  description: string;
  repairHistory: string;
  /** Category-specific characteristics such as model, year or memory. */
  attributes: { label: string; value: string }[];
  /** False when the source (office inventory) does not record holders. */
  assignmentTracked: boolean;
  assignee: {
    id: number | null;
    firstName: string;
    lastName: string;
    jobTitle: string;
    /** ISO date the asset was handed over. */
    assignedSince: string | null;
    photoFileId?: string | null;
  } | null;
  /** Holder history, newest first; empty for people who cannot manage it. */
  assignments: AssetAssignmentRecord[];
};

const assignmentStatus: Record<
  AssetAssignmentRecord["status"],
  { label: string; tone?: "success" | "warning" }
> = {
  scheduled: { label: "Assignment scheduled", tone: "warning" },
  active: { label: "Assigned", tone: "success" },
  completed: { label: "Assignment completed" },
  cancelled: { label: "Assignment cancelled" },
};

export const categoryIcons: Record<string, LucideIcon> = {
  laptop: Laptop,
  phone: Smartphone,
  monitor: Monitor,
  coffee_machine: Coffee,
  microwave: Microwave,
  charger: PlugZap,
};

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

/** Some imported past holders have no known start date. */
function formatShortDate(value: string | null) {
  if (!value) return "—";
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year}`;
}

function photoUrl(person: { photoFileId?: string | null }) {
  return person.photoFileId ? `/api/files/${person.photoFileId}` : null;
}

/** What inventory managers can do from the window. */
export type AssetManagement = {
  people: EmployeeSelectOption[];
  orgUnits: AssetOrgUnits;
  onChanged: () => void;
  /** Called with the code of a new copy, to open it. */
  onCopied: (assetTag: string) => void;
};

function ToolButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="icon"
      tooltip={label}
      aria-label={label}
      onClick={onClick}
    >
      <Icon size={15} />
    </Button>
  );
}

export function AssetDetailsDialog({
  asset,
  manage,
  onClose,
}: {
  asset: AssetDetails;
  manage?: AssetManagement;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const [assigning, setAssigning] = useState(false);
  const [editing, setEditing] = useState<"edit" | "copy" | null>(null);
  const [confirming, setConfirming] = useState<DataTableRowAction | null>(null);
  /** The planned handover being edited in the assign form. */
  const [editingPlan, setEditingPlan] = useState<AssetAssignmentRecord | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const saving = submitting || refreshing;
  const [error, setError] = useState("");
  const today = getDateContext().today;
  const retired = asset.status === "retired";
  const canAssign = Boolean(manage) && !retired;
  const people = (manage?.people ?? []).filter(
    (person) => person.id !== asset.assignee?.id,
  );
  const plan = asset.assignments.find((item) => item.status === "scheduled");

  function startAssigning(edit: AssetAssignmentRecord | null = null) {
    setError("");
    setEditing(null);
    setEditingPlan(edit);
    setAssigning(true);
  }

  function startEditing(mode: "edit" | "copy") {
    setError("");
    setAssigning(false);
    setEditing(mode);
  }

  async function submitAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const employeeId = Number(form.get("employeeId"));
    const assignedSince = String(form.get("assignedSince") ?? "");
    if (!employeeId) return setError(t("Select employee"));
    if (!assignedSince)
      return setError(t("Enter a valid date in DD.MM.YYYY format."));
    if (editingPlan && assignedSince <= today)
      return setError(t("A scheduled assignment must start after today."));
    await send({
      action: "item.assign",
      itemId: asset.id,
      assignedEmployeeId: employeeId,
      assignedSince,
      ...(editingPlan && { assignmentId: editingPlan.id }),
    });
  }

  async function send(command: Record<string, unknown>, after?: () => void) {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/inventory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(command),
      });
      // A proxy or worker error page is not JSON; fall back to a generic
      // message rather than showing a parser error.
      const result = (await response.json().catch(() => ({}))) as {
        error?: unknown;
      };
      if (!response.ok) {
        setError(
          typeof result.error === "string"
            ? t(result.error)
            : t("Inventory operation failed."),
        );
        return;
      }
      // Close the form together with the refreshed data, so the old holder
      // never shows again and the button stays busy until the update lands.
      startRefresh(() => {
        setAssigning(false);
        setEditing(null);
        setEditingPlan(null);
        manage?.onChanged();
        after?.();
      });
    } catch {
      setError(t("Inventory operation failed."));
    } finally {
      setSubmitting(false);
    }
  }

  function saveDetails(fields: Record<string, unknown>) {
    const copying = editing === "copy";
    void send(
      {
        action: copying ? "asset.copy" : "asset.update",
        itemId: asset.id,
        fields,
      },
      copying
        ? () => manage?.onCopied(String(fields.sku).toUpperCase())
        : undefined,
    );
  }

  const Icon = categoryIcons[asset.category] ?? MonitorSmartphone;
  const assignment = asset.assignee ? t("Assigned") : t("Not assigned");
  const specs = assetSpecFields(asset.category);
  const specLabels = new Set<string>(specs.map((spec) => spec.label));
  // Price, serial number and repairs are private: without inventory access
  // their empty rows are left out rather than shown as missing.
  const hidden = (value: string) => !asset.assignmentTracked && !value;
  const details: { label: string; value: string }[] = [
    { label: t("Code"), value: asset.assetTag },
    { label: t("Category"), value: t(asset.category) },
    ...[
      { label: t("Serial number"), value: asset.serialNumber },
      { label: t("Price"), value: asset.price },
    ].filter((item) => !hidden(item.value)),
    { label: t("Location"), value: asset.location },
    { label: t("Division"), value: asset.division },
    { label: t("Department"), value: asset.department },
    {
      label: t("Warranty ends"),
      value: asset.warrantyEnds ? formatDate(asset.warrantyEnds, locale) : "",
    },
    ...(hidden(asset.repairHistory)
      ? []
      : [{ label: t("Repair history"), value: asset.repairHistory }]),
    { label: t("Asset status"), value: t(retired ? "Archived" : "Active") },
    ...specs.map((spec) => ({
      label: t(spec.title),
      value:
        asset.attributes.find((item) => item.label === spec.label)?.value ?? "",
    })),
    ...asset.attributes
      .filter((item) => !specLabels.has(item.label))
      .map((item) => ({
        // Archived assets have no category of their own to pick fields by.
        label: t(
          ASSET_SPEC_FIELDS.find((spec) => spec.label === item.label)?.title ??
            item.label,
        ),
        value: item.value,
      })),
    { label: t("Description"), value: asset.description },
  ];

  function download() {
    const rows = [
      [t("Name"), asset.name],
      ...details.map((item) => [item.label, item.value]),
      [
        t("Assigned to"),
        asset.assignee
          ? `${asset.assignee.firstName} ${asset.assignee.lastName}`
          : assignment,
      ],
      [t("Assigned since"), asset.assignee?.assignedSince ?? ""],
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `asset-${asset.assetTag}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const assignee = asset.assignee;
  const assigneeCard = assignee && (
    <>
      <Avatar
        shape="circle"
        firstName={assignee.firstName}
        lastName={assignee.lastName}
        src={photoUrl(assignee)}
      />
      <span>
        <strong>
          {assignee.firstName} {assignee.lastName}
        </strong>
        {assignee.jobTitle && <span>{assignee.jobTitle}</span>}
        {assignee.assignedSince && (
          <small>
            {t("Since")} {formatShortDate(assignee.assignedSince)}
          </small>
        )}
      </span>
    </>
  );

  return (
    <DialogBackdrop
      onClose={onClose}
      // Only an open form holds unsaved input.
      confirmWhenDirty={assigning || editing !== null}
    >
      <div
        className="dialog asset-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-dialog-title"
      >
        <div className="asset-dialog-bar">
          <span>
            {t("Assets")} · {asset.assetTag}
          </span>
          {canAssign && (
            <ToolButton
              icon={Archive}
              label={t("Archive asset")}
              onClick={() =>
                setConfirming({
                  icon: Archive,
                  label: t("Archive"),
                  confirmTitle: t("Archive asset?"),
                  confirmText: t(
                    "The asset is returned from its holder and moves to archived assets.",
                  ),
                  danger: true,
                  onClick: () =>
                    void send({ action: "asset.archive", itemId: asset.id }),
                })
              }
            />
          )}
          {manage && (
            <>
              <ToolButton
                icon={Pencil}
                label={t("Edit asset")}
                onClick={() => startEditing("edit")}
              />
              {/* A copy of an archived asset would be born archived. */}
              {!retired && (
                <ToolButton
                  icon={Copy}
                  label={t("Duplicate asset")}
                  onClick={() => startEditing("copy")}
                />
              )}
            </>
          )}
          <ToolButton
            icon={ArrowDownToLine}
            label={t("Download asset details")}
            onClick={download}
          />
          <span className="asset-dialog-bar-divider" />
          <kbd>Esc</kbd>
          <ToolButton icon={X} label={t("Close")} onClick={onClose} />
        </div>

        <header className="asset-dialog-header">
          <span className="asset-dialog-icon">
            <Icon size={20} />
          </span>
          <div>
            <h2 id="asset-dialog-title" data-dialog-initial-focus>
              {asset.name}
              {(asset.assignmentTracked || asset.assignee) && (
                <Chip tone={asset.assignee ? "success" : undefined}>
                  {assignment}
                </Chip>
              )}
            </h2>
            <p>
              {[t(asset.category), asset.serialNumber]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {canAssign && !assigning && (
            <div className="asset-dialog-header-actions">
              {asset.assignee ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => startAssigning()}
                  >
                    <ArrowRightLeft size={14} /> {t("Reassign")}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={saving}
                    onClick={() =>
                      setConfirming({
                        icon: Undo2,
                        label: t("Mark as returned"),
                        confirmText: t(
                          "The assignment ends today and the asset becomes available.",
                        ),
                        onClick: () =>
                          void send({
                            action: "asset.return",
                            itemId: asset.id,
                          }),
                      })
                    }
                  >
                    <SquareCheck size={14} /> {t("Mark as returned")}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  disabled={saving}
                  onClick={() => startAssigning()}
                >
                  <UserPlus size={14} /> {t("Assign to employee")}
                </Button>
              )}
            </div>
          )}
        </header>

        <div className="asset-dialog-body">
          <div className="asset-dialog-main">
            {editing && manage ? (
              <AssetEditForm
                key={editing}
                asset={asset}
                copy={editing === "copy"}
                orgUnits={manage.orgUnits}
                saving={saving}
                error={error}
                onSubmit={saveDetails}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <h3>{t("Details")}</h3>
                <dl className="asset-dialog-details">
                  {details.map((item) => (
                    <div key={item.label}>
                      <dt>{item.label}</dt>
                      <dd data-empty={!item.value || undefined}>
                        {item.value || "—"}
                      </dd>
                    </div>
                  ))}
                </dl>
                <AssetQrCode
                  assetId={asset.id}
                  assetTag={asset.assetTag}
                  name={asset.name}
                />
              </>
            )}
          </div>

          <aside className="asset-dialog-side">
            <h3>{t("Current assignment")}</h3>
            {assigning ? (
              <form
                className="asset-dialog-assign-form"
                onSubmit={submitAssignment}
              >
                <Field label={t("Employee")}>
                  <SearchableSelect
                    name="employeeId"
                    options={employeeSelectOptions(people)}
                    defaultValue={editingPlan?.employeeId}
                    required
                    placeholder={t("Select employee")}
                    searchPlaceholder={t("Search employees")}
                    emptyLabel={t("No employees found.")}
                  />
                </Field>
                <DateField
                  name="assignedSince"
                  label={t("Assigned since")}
                  value={editingPlan?.startsOn ?? today}
                  required
                />
                {plan && !editingPlan && (
                  <p className="m-0 rounded-md bg-incora-yellow-light p-2">
                    {t(
                      "{name} is scheduled to receive this asset on {date}. That plan stays unless you cancel it.",
                    )
                      .replace(
                        "{name}",
                        `${plan.employee.firstName} ${plan.employee.lastName}`,
                      )
                      .replace("{date}", formatShortDate(plan.startsOn))}
                  </p>
                )}
                {error && <FormError>{error}</FormError>}
                <div className="asset-dialog-assign-actions">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    aria-busy="false"
                    onClick={() => {
                      setAssigning(false);
                      setEditingPlan(null);
                    }}
                  >
                    {t("Cancel")}
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={saving}
                    aria-busy={saving}
                  >
                    {t("Assign")}
                  </Button>
                </div>
              </form>
            ) : assignee ? (
              assignee.id !== null ? (
                <Link
                  className="asset-dialog-assignee"
                  href={`/employees/${assignee.id}`}
                >
                  {assigneeCard}
                </Link>
              ) : (
                <div className="asset-dialog-assignee">{assigneeCard}</div>
              )
            ) : (
              <div className="asset-dialog-assignment">
                <span className="asset-dialog-assignment-icon">
                  <UserPlus size={16} />
                </span>
                <strong>
                  {asset.assignmentTracked ? assignment : t("No data")}
                </strong>
                <p>
                  {!asset.assignmentTracked
                    ? t("Only inventory managers can see who holds this asset.")
                    : retired
                      ? t("This asset is archived.")
                      : t("This asset is available and not used by anyone.")}
                </p>
                {canAssign && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => startAssigning()}
                  >
                    {t("Assign to employee")}
                  </Button>
                )}
              </div>
            )}
            {!assigning && !editing && error && <FormError>{error}</FormError>}
            {plan && !assigning && (
              <>
                <h3 className="mt-4! flex items-center gap-2">
                  <CalendarClock size={14} /> {t("Scheduled assignment")}
                </h3>
                <div className="asset-dialog-assignee bg-incora-yellow-light!">
                  <Avatar
                    size="sm"
                    shape="circle"
                    firstName={plan.employee.firstName}
                    lastName={plan.employee.lastName}
                    src={photoUrl(plan.employee)}
                  />
                  <span className="flex-1">
                    <strong>
                      {plan.employee.firstName} {plan.employee.lastName}
                    </strong>
                    {plan.employee.jobTitle && (
                      <span>{plan.employee.jobTitle}</span>
                    )}
                    <small>
                      {t("Since")} {formatShortDate(plan.startsOn)}
                    </small>
                  </span>
                  {canAssign && (
                    <div className="[&_.icon-button]:border-0! [&_.icon-button]:bg-transparent!">
                      <ActionMenu
                        actions={[
                          {
                            icon: Pencil,
                            label: t("Edit"),
                            disabled: saving,
                            onClick: () => startAssigning(plan),
                          },
                          {
                            icon: Trash2,
                            label: t("Cancel assignment"),
                            danger: true,
                            disabled: saving,
                            confirmText: t(
                              "The asset stays with its current holder.",
                            ),
                            onClick: () =>
                              void send({
                                action: "item.assignment.cancel",
                                itemId: asset.id,
                                assignmentId: plan.id,
                              }),
                          },
                        ]}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
            {asset.assignments.length > 0 && (
              <>
                <h3 className="mt-4!">{t("Assignment history")}</h3>
                <ol className="asset-dialog-history">
                  {asset.assignments.map((item) => (
                    <li key={item.id}>
                      <strong>
                        {item.employee.firstName} {item.employee.lastName}
                      </strong>
                      <span>
                        {formatShortDate(item.startsOn)}
                        {/* A past holder with an unknown return date shows the issue date only. */}
                        {(item.endsOn || item.status === "active") &&
                          ` — ${item.endsOn ? formatShortDate(item.endsOn) : t("present")}`}
                      </span>
                      <Chip tone={assignmentStatus[item.status].tone}>
                        {t(assignmentStatus[item.status].label)}
                      </Chip>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </aside>
        </div>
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
    </DialogBackdrop>
  );
}
