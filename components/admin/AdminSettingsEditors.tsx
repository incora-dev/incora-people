"use client";

import { FormEvent, useState } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/LocaleProvider";
import { DialogBackdrop } from "@/components/ui/DialogBackdrop/DialogBackdrop";
import { OrgUnitsTable } from "@/components/admin/OrgUnitsTable";
import { ReportingLinesTable } from "@/components/admin/ReportingLinesTable";
import type {
  ExpensePolicyDto,
  LeaveBalanceDto,
  LeaveTypeDto,
  OrgUnitDto,
  ReportingPersonDto,
} from "@/modules/admin/types";
import { Button } from "@/components/ui/Button/Button";
import { Chip } from "@/components/ui/Chip/Chip";
import { EmptyState } from "@/components/ui/EmptyState/EmptyState";
import { Field } from "@/components/ui/Field/Field";
import { FormError } from "@/components/ui/FormError/FormError";

export function LeavePolicyDialog({
  policy,
  year,
  onClose,
  onSaved,
}: {
  policy: LeaveTypeDto;
  year: number;
  onClose: () => void;
  onSaved: (policy: LeaveTypeDto) => void;
}) {
  const { t } = useI18n();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/leave-types/${policy.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: data.get("name"),
        color: data.get("color"),
        defaultAllowance: Number(data.get("defaultAllowance")),
        requiresApproval: data.get("requiresApproval") === "on",
        applyToExisting: data.get("applyToExisting") === "on",
      }),
    });
    const result = (await response.json()) as {
      policy?: LeaveTypeDto;
      error?: string;
    };
    if (response.ok && result.policy) onSaved(result.policy);
    else setError(result.error ?? t("Could not save policy."));
  }
  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog">
        <div className="dialog-header">
          <div>
            <p className="eyebrow">{t("Leave policy")}</p>
            <h2>
              {t("Edit")} {policy.name}
            </h2>
          </div>
          <Button variant="icon" onClick={onClose}>
            <X size={18} />
          </Button>
        </div>
        <form className="form-grid" onSubmit={submit}>
          <Field label={t("Name")} className="span-two">
            <input name="name" defaultValue={policy.name} required />
          </Field>
          <Field label={t("Default days")}>
            <input
              name="defaultAllowance"
              type="number"
              min="0"
              defaultValue={policy.defaultAllowance}
              required
            />
          </Field>
          <Field label={t("Color")}>
            <input name="color" type="color" defaultValue={policy.color} />
          </Field>
          <label className="checkbox-field span-two">
            <input
              name="requiresApproval"
              type="checkbox"
              defaultChecked={policy.requiresApproval}
            />{" "}
            {t("Requests require approval")}
          </label>
          <label className="checkbox-field span-two">
            <input name="applyToExisting" type="checkbox" />{" "}
            {t("Apply the default allowance to all existing")} {year}{" "}
            {t("balances")}
          </label>
          {error && <FormError className="span-two">{error}</FormError>}
          <div className="dialog-actions span-two">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary">{t("Save policy")}</Button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}

export function BalanceDialog({
  balance,
  onClose,
  onSaved,
}: {
  balance: LeaveBalanceDto;
  onClose: () => void;
  onSaved: (
    balance: Pick<LeaveBalanceDto, "id" | "allowance" | "adjustment">,
  ) => void;
}) {
  const { t } = useI18n();
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch(`/api/admin/leave-balances/${balance.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        allowance: Number(data.get("allowance")),
        adjustment: Number(data.get("adjustment")),
        // Rejected if someone adjusted the balance since this form opened.
        expectedAdjustment: balance.adjustment,
      }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      balance?: Pick<LeaveBalanceDto, "id" | "allowance" | "adjustment">;
      error?: string;
    };
    if (response.ok && result.balance) onSaved(result.balance);
    else setError(t(result.error ?? "Could not save balance."));
  }
  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog">
        <div className="dialog-header">
          <div>
            <p className="eyebrow">{t("Individual balance")}</p>
            <h2>
              {balance.firstName} {balance.lastName} · {balance.typeName}
            </h2>
          </div>
          <Button variant="icon" onClick={onClose}>
            <X size={18} />
          </Button>
        </div>
        <form className="form-grid" onSubmit={submit}>
          <Field label={t("Annual allowance")}>
            <input
              name="allowance"
              type="number"
              min="0"
              defaultValue={balance.allowance}
              required
            />
          </Field>
          <Field label={t("Adjustment")}>
            <input
              name="adjustment"
              type="number"
              defaultValue={balance.adjustment}
              required
            />
          </Field>
          <p className="muted span-two">
            {t("Used days")} ({balance.used}){" "}
            {t(
              "are calculated from approved requests and cannot be edited directly.",
            )}
          </p>
          {error && <FormError className="span-two">{error}</FormError>}
          <div className="dialog-actions span-two">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary">{t("Save balance")}</Button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}

export function ExpensePolicySettings({
  policies,
  onSaved,
}: {
  policies: ExpensePolicyDto[];
  onSaved: (policy: ExpensePolicyDto) => void;
}) {
  const { t } = useI18n();
  const [error, setError] = useState("");
  if (!policies.length)
    return <EmptyState>Політику відшкодувань не налаштовано.</EmptyState>;
  const policy = policies[0];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const response = await fetch(
      `/api/admin/reimbursement-policies/${policy.id}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          currency: data.get("currency"),
          perRequestLimit: Number(data.get("perRequestLimit")),
          annualLimit: Number(data.get("annualLimit")),
          maxRequestsPerYear: Number(data.get("maxRequestsPerYear")),
          requiresReceipt: data.get("requiresReceipt") === "on",
          requiresApproval: data.get("requiresApproval") === "on",
          enabled: data.get("enabled") === "on",
        }),
      },
    );
    const result = (await response.json()) as {
      policy?: ExpensePolicyDto;
      error?: string;
    };
    if (response.ok && result.policy) onSaved(result.policy);
    else setError(result.error ?? t("Could not save reimbursement policy."));
  }
  return (
    <section className="panel policy-editor">
      <div className="data-panel-heading">
        <div>
          <h2>{t("Reimbursement policy")}</h2>
          <span>{t("Limits apply to every active employee account")}</span>
        </div>
        <Chip status={policy.enabled ? "active" : "inactive"}>
          {policy.enabled ? t("Enabled") : t("Disabled")}
        </Chip>
      </div>
      <form className="form-grid policy-form" onSubmit={submit}>
        <Field label={t("Policy name")} className="span-two">
          <input name="name" defaultValue={policy.name} required />
        </Field>
        <Field label={t("Currency")}>
          <select name="currency" defaultValue={policy.currency}>
            <option>UAH</option>
            <option>USD</option>
            <option>EUR</option>
          </select>
        </Field>
        <Field label={t("Requests per year")}>
          <input
            name="maxRequestsPerYear"
            type="number"
            min="1"
            defaultValue={policy.maxRequestsPerYear}
            required
          />
        </Field>
        <Field label={t("Maximum per request")}>
          <input
            name="perRequestLimit"
            type="number"
            min="1"
            defaultValue={policy.perRequestLimit / 100}
            required
          />
        </Field>
        <Field label={t("Annual amount limit")}>
          <input
            name="annualLimit"
            type="number"
            min="1"
            defaultValue={policy.annualLimit / 100}
            required
          />
        </Field>
        <label className="checkbox-field">
          <input
            name="requiresReceipt"
            type="checkbox"
            defaultChecked={policy.requiresReceipt}
          />{" "}
          {t("Receipt is required")}
        </label>
        <label className="checkbox-field">
          <input
            name="requiresApproval"
            type="checkbox"
            defaultChecked={policy.requiresApproval}
          />{" "}
          {t("Manager or HR approval")}
        </label>
        <label className="checkbox-field span-two">
          <input
            name="enabled"
            type="checkbox"
            defaultChecked={policy.enabled}
          />{" "}
          {t("Policy is active and employees may submit expenses")}
        </label>
        {error && <FormError className="span-two">{error}</FormError>}
        <div className="dialog-actions span-two">
          <Button variant="primary">{t("Save reimbursement policy")}</Button>
        </div>
      </form>
    </section>
  );
}

export function OrganizationSettings({
  units,
  people,
  onUnitsChange,
  onPeopleChange,
  onMessage,
}: {
  units: OrgUnitDto[];
  people: ReportingPersonDto[];
  onUnitsChange: React.Dispatch<React.SetStateAction<OrgUnitDto[]>>;
  onPeopleChange: React.Dispatch<React.SetStateAction<ReportingPersonDto[]>>;
  onMessage: (message: string, kind?: "success" | "error") => void;
}) {
  const { t } = useI18n();
  const [addOpen, setAddOpen] = useState(false);
  return (
    <>
      <OrgUnitsTable
        units={units}
        people={people}
        onMessage={onMessage}
        onAdd={() => setAddOpen(true)}
        onSaved={(saved) =>
          onUnitsChange((items) =>
            items.map((item) => (item.id === saved.id ? saved : item)),
          )
        }
      />
      <ReportingLinesTable
        people={people}
        units={units}
        onMessage={onMessage}
        onSaved={(saved) =>
          onPeopleChange((items) =>
            items.map((item) =>
              item.id === saved.id ? { ...item, ...saved } : item,
            ),
          )
        }
      />
      {addOpen && (
        <AddUnitDialog
          units={units}
          people={people}
          onClose={() => setAddOpen(false)}
          onCreated={(unit) => {
            onUnitsChange((items) => [...items, unit]);
            setAddOpen(false);
            onMessage(t("Organization unit created."));
          }}
        />
      )}
    </>
  );
}

function AddUnitDialog({
  units,
  people,
  onClose,
  onCreated,
}: {
  units: OrgUnitDto[];
  people: ReportingPersonDto[];
  onClose: () => void;
  onCreated: (unit: OrgUnitDto) => void;
}) {
  const { t } = useI18n();
  const [error, setError] = useState("");
  const [unitType, setUnitType] = useState<"division" | "department" | "team">(
    "division",
  );
  const parentType =
    unitType === "department"
      ? "division"
      : unitType === "team"
        ? "department"
        : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(
      new FormData(event.currentTarget).entries(),
    );
    const response = await fetch("/api/admin/org-units", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as {
      unit?: OrgUnitDto;
      error?: string;
    };
    if (response.ok && result.unit) onCreated(result.unit);
    else setError(result.error ?? t("Could not create unit."));
  }
  return (
    <DialogBackdrop onClose={onClose}>
      <div className="dialog small-dialog">
        <div className="dialog-header">
          <div>
            <p className="eyebrow">{t("Organization")}</p>
            <h2>{t("Add organization unit")}</h2>
          </div>
          <Button variant="icon" onClick={onClose}>
            <X size={18} />
          </Button>
        </div>
        <form className="form-grid" onSubmit={submit}>
          <Field label={t("Type")}>
            <select
              name="type"
              value={unitType}
              onChange={(event) =>
                setUnitType(event.target.value as typeof unitType)
              }
            >
              <option value="division">{t("Division")}</option>
              <option value="department">{t("Department")}</option>
              <option value="team">{t("Team")}</option>
            </select>
          </Field>
          <Field label={t("Name")}>
            <input name="name" required />
          </Field>
          <Field label={t("Parent")}>
            <select
              name="parentId"
              required={parentType !== null}
              disabled={parentType === null}
            >
              <option value="">
                {t(parentType ? "Select parent" : "No parent")}
              </option>
              {units
                .filter((unit) => unit.type === parentType && unit.active)
                .map((unit) => (
                  <option value={unit.id} key={unit.id}>
                    {unit.name}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={t("Lead")}>
            <select name="leadEmployeeId">
              <option value="">{t("No lead")}</option>
              {people.map((person) => (
                <option value={person.id} key={person.id}>
                  {person.firstName} {person.lastName}
                </option>
              ))}
            </select>
          </Field>
          {error && <FormError className="span-two">{error}</FormError>}
          <div className="dialog-actions span-two">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button variant="primary">{t("Create unit")}</Button>
          </div>
        </form>
      </div>
    </DialogBackdrop>
  );
}
