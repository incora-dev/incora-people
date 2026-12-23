"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Box,
  ExternalLink,
  Package,
  Pencil,
  Plus,
  Trash2,
  Undo2,
} from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { categoryIcons } from "@/components/assets/AssetDetailsDialog";
import {
  assetLine,
  formatDate,
  type EmployeeAsset,
} from "@/components/assets/employee-asset-line";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import {
  ConfirmActionDialog,
  type DataTableRowAction,
} from "@/components/ui/DataTable";
import { DateField } from "@/components/ui/DateField";
import {
  DialogActions,
  DialogBackdrop,
  DialogBody,
  DialogHeader,
} from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import { LinkButton } from "@/components/ui/LinkButton";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { getDateContext } from "@/modules/shared/date";

/** A row's handover in the form the inventory API takes. */
type Handover = { itemId: number; assignmentId: number };

export function EmployeeAssets({
  assets,
  showManageLink,
  ownProfile,
  canManage,
  employeeId,
}: {
  assets: EmployeeAsset[];
  /** Links to /assets: own assets, or company assets with access. */
  showManageLink: boolean;
  /** On the viewer's own profile the link opens the Mine tab. */
  ownProfile: boolean;
  /** Inventory managers return assets and correct or delete handovers. */
  canManage: boolean;
  employeeId: number;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [editing, setEditing] = useState<EmployeeAsset | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [confirming, setConfirming] = useState<DataTableRowAction | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = submitting || refreshing;
  const held = assets.filter((asset) => !asset.returnedOn);
  const returned = assets.filter((asset) => asset.returnedOn);

  /** Sends an inventory command; true once it is saved. */
  async function send(command: Record<string, unknown>) {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/inventory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(command),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: unknown;
      };
      if (!response.ok) {
        setError(
          typeof result.error === "string"
            ? t(result.error)
            : t("Inventory operation failed."),
        );
        return false;
      }
      startRefresh(() => router.refresh());
      return true;
    } catch {
      setError(t("Inventory operation failed."));
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  function confirmReturn(asset: EmployeeAsset) {
    setConfirming({
      icon: Undo2,
      label: t("Return"),
      confirmTitle: `${t("Return")}: ${asset.name}?`,
      confirmText: t(
        "The assignment ends today and the asset becomes available.",
      ),
      onClick: () => void send({ action: "asset.return", itemId: asset.id }),
    });
  }

  function actionsFor(asset: EmployeeAsset) {
    // Legacy register rows have no handover to change.
    if (!canManage || asset.assignmentId === null) return null;
    const handover: Handover = {
      itemId: asset.id,
      assignmentId: asset.assignmentId,
    };
    return (
      // Small screens: top-aligned with the name, Return as an icon only.
      <div className="-mr-1.5 ml-auto flex shrink-0 items-center gap-2 max-[720px]:-mr-3.5 max-[720px]:-mt-3.5 max-[720px]:gap-0 max-[720px]:self-start">
        {!asset.returnedOn && (
          <>
            <Button
              type="button"
              variant="ghost"
              className="max-[720px]:hidden!"
              disabled={busy}
              onClick={() => confirmReturn(asset)}
            >
              <Undo2 size={14} aria-hidden="true" /> {t("Return")}
            </Button>
            <Button
              type="button"
              variant="icon"
              className="hidden! max-[720px]:-mr-2 max-[720px]:inline-flex! max-[720px]:w-8!"
              tooltip={t("Return")}
              disabled={busy}
              onClick={() => confirmReturn(asset)}
            >
              <Undo2 size={16} aria-hidden="true" />
            </Button>
          </>
        )}
        <ActionMenu
          actions={[
            {
              icon: Pencil,
              label: t("Edit"),
              disabled: busy,
              onClick: () => {
                setError("");
                setEditing(asset);
              },
            },
            {
              icon: Trash2,
              label: t("Delete"),
              danger: true,
              disabled: busy,
              confirmTitle: `${t("Delete assignment")}: ${asset.name}?`,
              confirmText: t(
                "The handover is removed from the history. The asset itself stays.",
              ),
              onClick: () =>
                void send({ action: "item.assignment.delete", ...handover }),
            },
          ]}
        />
      </div>
    );
  }

  return (
    <Card
      className="span-profile-grid"
      id="assets"
      title={t("Assets")}
      icon={<Package />}
      actions={
        <>
          {canManage && (
            <Button
              type="button"
              variant="icon"
              tooltip={t("Assign asset")}
              disabled={busy}
              onClick={() => {
                setError("");
                setAssigning(true);
              }}
            >
              <Plus size={16} />
            </Button>
          )}
          {showManageLink && (
            <LinkButton
              variant="icon"
              href={ownProfile ? "/assets?scope=mine" : "/assets"}
              tooltip={t("Manage assets")}
            >
              <ExternalLink size={16} />
            </LinkButton>
          )}
        </>
      }
    >
      {error && !editing && !assigning && <FormError>{error}</FormError>}
      {assets.length === 0 ? (
        <EmptyState>
          {t("No equipment is assigned to this employee.")}
        </EmptyState>
      ) : (
        [
          { id: "held", title: "In use", rows: held },
          { id: "returned", title: "Returned assets", rows: returned },
        ]
          .filter((section) => section.rows.length > 0)
          .map((section) => (
            <section key={section.title} className="grid">
              <h3
                id={`employee-assets-${section.id}`}
                className="m-0! pt-2 text-(length:--text-xs)! font-medium text-muted"
              >
                {t(section.title)}
              </h3>
              <ul
                className="m-0 grid list-none p-0"
                aria-labelledby={`employee-assets-${section.id}`}
              >
                {section.rows.map((asset) => (
                  <AssetRow
                    key={`${asset.assetTag}-${asset.id}-${asset.assignmentId}`}
                    asset={asset}
                    actions={actionsFor(asset)}
                  />
                ))}
              </ul>
            </section>
          ))
      )}
      {assigning && (
        <AssignDialog
          busy={busy}
          error={error}
          onClose={() => {
            setError("");
            setAssigning(false);
          }}
          onCancelPlan={(itemId, assignmentId) =>
            send({ action: "item.assignment.cancel", itemId, assignmentId })
          }
          onSave={async (itemId, assignedSince) => {
            const saved = await send({
              action: "item.assign",
              itemId,
              assignedEmployeeId: employeeId,
              assignedSince,
            });
            if (saved) setAssigning(false);
          }}
        />
      )}
      {editing && editing.assignmentId !== null && (
        <HandoverDialog
          asset={editing}
          busy={busy}
          error={error}
          onClose={() => {
            setError("");
            setEditing(null);
          }}
          onSave={async (dates) => {
            const saved = await send({
              action: "item.assignment.update",
              itemId: editing.id,
              assignmentId: editing.assignmentId,
              ...dates,
            });
            if (saved) setEditing(null);
          }}
        />
      )}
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
    </Card>
  );
}

function AssetRow({
  asset,
  actions,
}: {
  asset: EmployeeAsset;
  actions: ReactNode;
}) {
  const { t } = useI18n();
  const Icon = categoryIcons[asset.category] ?? Box;
  return (
    <li className="flex items-center gap-3 border-b border-neutral-bg py-3 last:border-b-0">
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-lg ${
          asset.returnedOn
            ? "bg-neutral-bg text-muted"
            : "bg-incora-yellow-light text-incora-yellow-dark"
        }`}
      >
        <Icon size={19} aria-hidden="true" />
      </span>
      <div className="grid min-w-0 gap-0.5">
        <strong
          className={`text-(length:--text-sm) font-medium ${
            asset.returnedOn ? "text-muted" : "text-black"
          }`}
        >
          {asset.name}
        </strong>
        <span className="text-(length:--text-xs) text-muted">
          {assetLine(asset, t)}
        </span>
      </div>
      {/* Legacy register rows can still be in repair or retired. */}
      {!asset.returnedOn && asset.status !== "assigned" && (
        <Chip className="ml-auto" status={asset.status}>
          {t(asset.status)}
        </Chip>
      )}
      {actions}
    </li>
  );
}

/** Issue date, and the return date of a past handover. */
function HandoverDialog({
  asset,
  busy,
  error,
  onClose,
  onSave,
}: {
  asset: EmployeeAsset;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (dates: { startsOn: string; endsOn?: string }) => void;
}) {
  const { t } = useI18n();
  const [startsOn, setStartsOn] = useState(asset.issuedOn?.slice(0, 10) ?? "");
  const [endsOn, setEndsOn] = useState(asset.returnedOn?.slice(0, 10) ?? "");
  const past = Boolean(asset.returnedOn);
  const invalid = !startsOn || (past && (!endsOn || endsOn < startsOn));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalid) return;
    onSave(past ? { startsOn, endsOn } : { startsOn });
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog compact-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-asset-handover-title"
      >
        <DialogHeader
          title={`${t("Edit assignment")}: ${asset.name}`}
          titleId="employee-asset-handover-title"
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <div className="span-two">
              <DateField
                name="startsOnDisplay"
                label={t("Issued")}
                value={startsOn}
                required
                onValueChange={setStartsOn}
              />
            </div>
            {past && (
              <div className="span-two">
                <DateField
                  name="endsOnDisplay"
                  label={t("Returned")}
                  value={endsOn}
                  min={startsOn || undefined}
                  required
                  onValueChange={setEndsOn}
                />
              </div>
            )}
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button type="submit" variant="primary" disabled={invalid || busy}>
              {busy ? t("Saving…") : t("Save")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}

type FreeAsset = {
  id: number;
  name: string;
  assetTag: string;
  planId: number | null;
  plannedOn: string | null;
};

/**
 * Hands a free laptop or monitor to this employee; a future date plans it.
 * An asset already planned for someone can be given until that date, or its
 * plan cancelled first.
 */
function AssignDialog({
  busy,
  error,
  onClose,
  onSave,
  onCancelPlan,
}: {
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (itemId: number, assignedSince: string) => void;
  /** Cancels a planned handover; true once it is cancelled. */
  onCancelPlan: (itemId: number, planId: number) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [options, setOptions] = useState<FreeAsset[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [version, setVersion] = useState(0);
  const [itemId, setItemId] = useState<number | null>(null);
  const [assignedSince, setAssignedSince] = useState(getDateContext().today);
  const picked = options?.find((item) => item.id === itemId);
  const plannedOn = picked?.plannedOn ?? null;
  const afterPlan = plannedOn !== null && assignedSince >= plannedOn;

  // Loaded when the dialog opens (and again after a plan is cancelled), so
  // profiles do not pay for it.
  useEffect(() => {
    let live = true;
    fetch("/api/inventory/unassigned-assets")
      .then((response) =>
        response.ok
          ? (response.json() as Promise<FreeAsset[]>)
          : Promise.reject(new Error()),
      )
      .then((items) => live && setOptions(items))
      .catch(() => live && setLoadError(t("Inventory operation failed.")));
    return () => {
      live = false;
    };
  }, [version, t]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (itemId && assignedSince && !afterPlan) onSave(itemId, assignedSince);
  }

  return (
    <DialogBackdrop onClose={onClose}>
      <div
        className="dialog compact-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-asset-assign-title"
      >
        <DialogHeader
          title={t("Assign asset")}
          titleId="employee-asset-assign-title"
          onClose={onClose}
        />
        <form className="dialog-form" onSubmit={submit}>
          <DialogBody className="form-grid">
            <Field label={t("Asset")} className="span-two">
              {options ? (
                <SearchableSelect
                  name="itemId"
                  required
                  onValueChange={setItemId}
                  options={options.map((item) => ({
                    id: item.id,
                    label: item.name,
                    description: item.assetTag,
                  }))}
                  placeholder={t("Choose an asset")}
                  searchPlaceholder={t("Search by name or code")}
                  emptyLabel={t("No free assets.")}
                />
              ) : (
                <span className="text-muted">{loadError || t("Loading…")}</span>
              )}
            </Field>
            <div className="span-two">
              <DateField
                name="assignedSinceDisplay"
                label={t("Issued")}
                value={assignedSince}
                required
                onValueChange={setAssignedSince}
              />
            </div>
            {picked?.planId != null && plannedOn && (
              <div className="span-two grid justify-items-start gap-2 rounded-md bg-incora-yellow-light p-2">
                <p className="m-0">
                  {t(
                    "This asset is scheduled to be handed over on {date}. It can be assigned until then.",
                  ).replace("{date}", formatDate(plannedOn))}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    if (await onCancelPlan(picked.id, picked.planId!))
                      setVersion(version + 1);
                  }}
                >
                  {t("Cancel scheduled assignment")}
                </Button>
              </div>
            )}
            {afterPlan && (
              <FormError className="span-two">
                {t("The issue date must be before the scheduled handover.")}
              </FormError>
            )}
            {error && <FormError className="span-two">{error}</FormError>}
          </DialogBody>
          <DialogActions>
            <Button
              type="submit"
              variant="primary"
              disabled={!options || !assignedSince || afterPlan || busy}
            >
              {busy ? t("Saving…") : t("Assign")}
            </Button>
          </DialogActions>
        </form>
      </div>
    </DialogBackdrop>
  );
}
