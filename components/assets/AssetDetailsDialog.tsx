"use client";

import { useState, useTransition, type FormEvent } from "react";
import {
  CalendarClock,
  Coffee,
  Download,
  Laptop,
  Microwave,
  Monitor,
  MonitorSmartphone,
  Pencil,
  PlugZap,
  Plus,
  Smartphone,
  Trash2,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DateField } from "@/components/ui/DateField";
import { DialogBackdrop } from "@/components/ui/Dialog";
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

const categoryIcons: Record<string, LucideIcon> = {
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

function assignmentPhoto(item: AssetAssignmentRecord) {
  return item.employee.photoFileId
    ? `/api/files/${item.employee.photoFileId}`
    : null;
}

/** Lets inventory managers hand the asset over to a current employee. */
export type AssetAssignment = {
  people: EmployeeSelectOption[];
  onAssigned: () => void;
};

export function AssetDetailsDialog({
  asset,
  assign,
  onClose,
}: {
  asset: AssetDetails;
  assign?: AssetAssignment;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const [assigning, setAssigning] = useState(false);
  /** The planned handover being edited in the assign form. */
  const [editingPlan, setEditingPlan] = useState<AssetAssignmentRecord | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const saving = submitting || refreshing;
  const [error, setError] = useState("");
  const today = getDateContext().today;
  const canAssign = Boolean(assign) && asset.status !== "retired";
  const people = (assign?.people ?? []).filter(
    (person) => person.id !== asset.assignee?.id,
  );
  const plan = asset.assignments.find((item) => item.status === "scheduled");

  function startAssigning(edit: AssetAssignmentRecord | null = null) {
    setError("");
    setEditingPlan(edit);
    setAssigning(true);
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

  async function send(command: Record<string, unknown>) {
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
        setEditingPlan(null);
        assign?.onAssigned();
      });
    } catch {
      setError(t("Inventory operation failed."));
    } finally {
      setSubmitting(false);
    }
  }
  const Icon = categoryIcons[asset.category] ?? MonitorSmartphone;
  const assignment = asset.assignee
    ? t("Assigned")
    : asset.status === "repair"
      ? t("In repair")
      : t("Not assigned");
  const details: { label: string; value: string }[] = [
    { label: t("Code"), value: asset.assetTag },
    { label: t("Category"), value: t(asset.category) },
    { label: t("Serial number"), value: asset.serialNumber },
    { label: t("Price"), value: asset.price },
    { label: t("Location"), value: asset.location },
    { label: t("Division"), value: asset.division },
    { label: t("Department"), value: asset.department },
    {
      label: t("Warranty ends"),
      value: asset.warrantyEnds ? formatDate(asset.warrantyEnds, locale) : "",
    },
    ...asset.attributes.map((item) => ({
      label: t(item.label),
      value: item.value,
    })),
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
      [t("Description"), asset.description],
      [t("Repair history"), asset.repairHistory],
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

  return (
    <DialogBackdrop onClose={onClose}>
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
          <Button
            type="button"
            variant="icon"
            onClick={download}
            aria-label={t("Download")}
            title={t("Download")}
          >
            <Download size={18} />
          </Button>
          <span className="asset-dialog-bar-divider" />
          <kbd>Esc</kbd>
          <Button
            type="button"
            variant="icon"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={18} />
          </Button>
        </div>

        <header className="asset-dialog-header">
          <span className="asset-dialog-icon">
            <Icon size={22} />
          </span>
          <div>
            <h2 id="asset-dialog-title">
              {asset.name}
              {asset.assignmentTracked && (
                <span
                  className={`asset-unassigned${asset.assignee ? " asset-assigned" : ""}`}
                >
                  {assignment}
                </span>
              )}
            </h2>
            <p>
              {[t(asset.category), asset.serialNumber]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {canAssign && !assigning && (
            <Button
              type="button"
              variant="primary"
              className="asset-dialog-assign"
              onClick={() => startAssigning()}
            >
              <Plus size={16} /> {t("Assign")}
            </Button>
          )}
        </header>

        <div className="asset-dialog-body grid-rows-[max-content] overflow-y-auto">
          <section className="asset-dialog-main overflow-visible! min-[761px]:min-h-[425px]">
            <h3>{t("Details")}</h3>
            <dl className="asset-dialog-details">
              {details
                .filter(
                  (item, index) =>
                    asset.assignmentTracked || index < 2 || item.value,
                )
                .map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd>{item.value || "—"}</dd>
                  </div>
                ))}
            </dl>
            <h3>{t("Description")}</h3>
            <p className="asset-dialog-description">
              {asset.description || "—"}
            </p>
            {(asset.assignmentTracked || asset.repairHistory) && (
              <>
                <h3>{t("Repair history")}</h3>
                <p className="asset-dialog-description">
                  {asset.repairHistory || "—"}
                </p>
              </>
            )}
          </section>

          <aside className="asset-dialog-side">
            <h3>{t("Current assignment")}</h3>
            {assigning ? (
              <form
                className="asset-dialog-assign-form"
                onSubmit={submitAssignment}
                noValidate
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
            ) : asset.assignee ? (
              <div className="asset-dialog-assignee">
                <Avatar
                  firstName={asset.assignee.firstName}
                  lastName={asset.assignee.lastName}
                />
                <div>
                  <strong>
                    {asset.assignee.firstName} {asset.assignee.lastName}
                  </strong>
                  {asset.assignee.jobTitle && (
                    <span>{asset.assignee.jobTitle}</span>
                  )}
                  {asset.assignee.assignedSince && (
                    <small>
                      {t("Since")}{" "}
                      {formatShortDate(asset.assignee.assignedSince)}
                    </small>
                  )}
                </div>
              </div>
            ) : (
              <div className="asset-dialog-assignment">
                {
                  <>
                    <span className="asset-dialog-assignment-icon">
                      <UserPlus size={20} />
                    </span>
                    <strong>
                      {asset.assignmentTracked ? assignment : t("No data")}
                    </strong>
                    <p>
                      {!asset.assignmentTracked
                        ? t(
                            "Only inventory managers can see who holds this asset.",
                          )
                        : asset.status === "repair"
                          ? t("This asset is being repaired.")
                          : t(
                              "This asset is available and not used by anyone.",
                            )}
                    </p>
                    {canAssign && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="asset-dialog-assign-inline"
                        onClick={() => startAssigning()}
                      >
                        <Plus size={16} /> {t("Assign")}
                      </Button>
                    )}
                  </>
                }
              </div>
            )}
            {plan && !assigning && (
              <>
                <h3 className="mt-4! flex items-center gap-2">
                  <CalendarClock size={14} /> {t("Scheduled assignment")}
                </h3>
                <div className="asset-dialog-assignee bg-incora-yellow-light">
                  <Avatar
                    firstName={plan.employee.firstName}
                    lastName={plan.employee.lastName}
                    src={assignmentPhoto(plan)}
                  />
                  <div className="min-w-0 flex-1">
                    <strong>
                      {plan.employee.firstName} {plan.employee.lastName}
                    </strong>
                    {plan.employee.jobTitle && (
                      <span>{plan.employee.jobTitle}</span>
                    )}
                    <small>
                      {t("Since")} {formatShortDate(plan.startsOn)}
                    </small>
                    <Chip tone="warning" className="justify-self-start">
                      {t("Assignment scheduled")}
                    </Chip>
                  </div>
                  {canAssign && (
                    <div className="-mt-2 [&_.icon-button]:border-0! [&_.icon-button]:bg-transparent!">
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
                {error && !assigning && <FormError>{error}</FormError>}
              </>
            )}
          </aside>
          {asset.assignments.length > 0 && (
            <section className="col-span-full border-t border-neutral-bg px-5 pt-4 pb-6">
              <h3>{t("Assignment history")}</h3>
              <ol className="m-0 grid max-h-80 list-none gap-2 overflow-y-auto p-0">
                {asset.assignments.map((item) => (
                  <li
                    key={item.id}
                    className={`flex items-center gap-3 rounded-md p-2 ${item.status === "scheduled" ? "bg-incora-yellow-light" : "border border-neutral-bg"}`}
                  >
                    <Avatar
                      size="sm"
                      firstName={item.employee.firstName}
                      lastName={item.employee.lastName}
                      src={assignmentPhoto(item)}
                    />
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <strong className="font-medium">
                        {item.employee.firstName} {item.employee.lastName}
                      </strong>
                      {item.employee.jobTitle && (
                        <span className="text-muted">
                          {item.employee.jobTitle}
                        </span>
                      )}
                    </div>
                    <span className="text-muted whitespace-nowrap">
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
            </section>
          )}
        </div>
      </div>
    </DialogBackdrop>
  );
}
