"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import {
  DialogBackdrop,
  DialogHeader,
  DialogBody,
} from "@/components/ui/Dialog";
import {
  SearchableSelect,
  employeeSelectOptions,
  type EmployeeSelectOption,
} from "@/components/ui/SearchableSelect";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { FormError } from "@/components/ui/FormError";
export type AccessGrant = {
  employeeId: number;
  firstName: string;
  lastName: string;
  jobTitle: string;
};

export type AccessGrantsData = {
  grants: AccessGrant[];
  /** Current employees who may be granted access. */
  people: EmployeeSelectOption[];
};

/** HR and super administrators grant or revoke one right per person. */
export function AccessGrantsDialog({
  endpoint,
  title,
  description,
  grants,
  people,
  onChange,
  onClose,
}: {
  /** POST { employeeIds, granted } here; it answers with the saved grants. */
  endpoint: string;
  title: string;
  description: string;
  grants: AccessGrant[];
  people: EmployeeSelectOption[];
  /** Receives the saved grants after every change. */
  onChange: (grants: AccessGrant[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Remounts the employee picker after a successful grant to clear it.
  const [pickerKey, setPickerKey] = useState(0);
  const candidateOptions = useMemo(() => {
    const grantedIds = new Set(grants.map((grant) => grant.employeeId));
    return employeeSelectOptions(
      people.filter((person) => !grantedIds.has(person.id)),
    );
  }, [grants, people]);

  async function update(employeeIds: number[], granted: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ employeeIds, granted }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        grants?: AccessGrant[];
        error?: unknown;
      };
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
        className="dialog access-grants-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <DialogHeader
          title={title}
          titleId={titleId}
          onClose={onClose}
          description={description}
        />
        <DialogBody>
          <form className="access-grants-form" onSubmit={grant}>
            <SearchableSelect
              multiOptions
              required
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
          {error && <FormError>{error}</FormError>}

          {grants.length === 0 ? (
            <EmptyState>{t("Nobody else has access yet.")}</EmptyState>
          ) : (
            <ul className="access-grants-list">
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
                    tooltip={t("Revoke access")}
                    onClick={() => void update([grant.employeeId], false)}
                  >
                    <Trash2 size={16} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogBody>
      </div>
    </DialogBackdrop>
  );
}
