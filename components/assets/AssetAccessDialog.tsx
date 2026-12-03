"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DialogBackdrop } from "@/components/ui/DialogBackdrop";
import { SearchableMultiSelect } from "@/components/ui/SearchableMultiSelect";
import {
  employeeMultiSelectOptions,
  type EmployeeSelectOption,
} from "@/components/ui/SearchableEmployeeSelect";
import type { CompanyAssetsAccessGrant } from "@/modules/assets/company-assets-access";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";

export type CompanyAssetsAccessData = {
  grants: CompanyAssetsAccessGrant[];
  /** Current employees who may be granted access. */
  people: EmployeeSelectOption[];
};

/** HR and super administrators grant or revoke company assets per person. */
export function AssetAccessDialog({
  grants,
  people,
  onChange,
  onClose,
}: {
  grants: CompanyAssetsAccessGrant[];
  people: EmployeeSelectOption[];
  /** Receives the saved grants after every change. */
  onChange: (grants: CompanyAssetsAccessGrant[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Remounts the employee picker after a successful grant to clear it.
  const [pickerKey, setPickerKey] = useState(0);
  const candidateOptions = useMemo(() => {
    const grantedIds = new Set(grants.map((grant) => grant.employeeId));
    return employeeMultiSelectOptions(
      people.filter((person) => !grantedIds.has(person.id)),
    );
  }, [grants, people]);

  async function update(employeeIds: number[], granted: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/assets/access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ employeeIds, granted }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        grants?: CompanyAssetsAccessGrant[];
        error?: unknown;
        reauthenticateUrl?: string;
      };
      if (response.status === 428 && result.reauthenticateUrl) {
        window.location.assign(result.reauthenticateUrl);
        return false;
      }
      if (!response.ok || !result.grants) {
        setError(
          typeof result.error === "string"
            ? t(result.error)
            : t("Could not update access."),
        );
        return false;
      }
      onChange(result.grants);
      return true;
    } catch {
      setError(t("Could not update access."));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let employeeIds: number[] = [];
    try {
      employeeIds = JSON.parse(
        String(new FormData(event.currentTarget).get("employeeIds") ?? "[]"),
      ) as number[];
    } catch {
      employeeIds = [];
    }
    if (employeeIds.length === 0) return setError(t("Select employees"));
    if (await update(employeeIds, true)) setPickerKey((key) => key + 1);
  }

  return (
    <DialogBackdrop onClose={onClose} confirmWhenDirty={false}>
      <div
        className="dialog asset-access-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-access-title"
      >
        <header className="dialog-header">
          <div>
            <h2 id="asset-access-title">{t("Access to assets")}</h2>
            <p>
              {t(
                "HR and super administrators always have access. Grant it to anyone else here.",
              )}
            </p>
          </div>
          <Button
            type="button"
            variant="icon"
            onClick={onClose}
            aria-label={t("Close")}
          >
            <X size={18} />
          </Button>
        </header>

        <form className="asset-access-form" onSubmit={grant} noValidate>
          <SearchableMultiSelect
            key={pickerKey}
            name="employeeIds"
            options={candidateOptions}
            label={t("Employees")}
            placeholder={t("Select employees")}
            searchPlaceholder={t("Search employees")}
            emptyLabel={t("No employees found.")}
            selectedLabel={(count) => `${t("Selected employees")}: ${count}`}
          />
          <Button
            type="submit"
            variant="primary"
            disabled={busy}
            aria-busy={busy}
          >
            <Plus size={16} /> {t("Grant access")}
          </Button>
        </form>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {grants.length === 0 ? (
          <EmptyState>{t("Nobody else has access yet.")}</EmptyState>
        ) : (
          <ul className="asset-access-list">
            {grants.map((grant) => (
              <li key={grant.employeeId}>
                <Avatar
                  size="sm"
                  firstName={grant.firstName}
                  lastName={grant.lastName}
                />
                <span>
                  <strong>
                    {grant.firstName} {grant.lastName}
                  </strong>
                  {grant.jobTitle && <small>{grant.jobTitle}</small>}
                </span>
                <Button
                  type="button"
                  variant="icon"
                  disabled={busy}
                  aria-label={`${t("Revoke access")} ${grant.firstName} ${grant.lastName}`}
                  title={t("Revoke access")}
                  onClick={() => void update([grant.employeeId], false)}
                >
                  <Trash2 size={16} />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </DialogBackdrop>
  );
}
