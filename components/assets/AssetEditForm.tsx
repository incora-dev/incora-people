"use client";

import { useState, type FormEvent } from "react";
import { useI18n } from "@/components/LocaleProvider";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Field } from "@/components/ui/Field";
import { FormError } from "@/components/ui/FormError";
import {
  assetSpecFields,
  mergeAttributes,
  parseAttributeLines,
} from "@/modules/inventory/asset-specs";
import type { AssetDetails } from "./AssetDetailsDialog";

export type AssetOrgUnits = { divisions: string[]; departments: string[] };

/** Choices plus the current value when it is not among them. */
function withCurrent(options: string[], current: string) {
  return current && !options.includes(current)
    ? [...options, current]
    : options;
}

/** Every characteristic of an asset, for an edit or for a copy. */
export function AssetEditForm({
  asset,
  copy,
  orgUnits,
  saving,
  error,
  onSubmit,
  onCancel,
}: {
  asset: AssetDetails;
  /** A new asset from this one: code and serial number start empty. */
  copy: boolean;
  orgUnits: AssetOrgUnits;
  saving: boolean;
  error: string;
  onSubmit: (fields: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [category, setCategory] = useState(asset.category);
  const specs = assetSpecFields(category);
  const specLabels = new Set<string>(specs.map((spec) => spec.label));
  const value = (label: string) =>
    asset.attributes.find((item) => item.label === label)?.value ?? "";
  const retired = asset.category === "written_off";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    onSubmit({
      sku: text("sku"),
      name: text("name"),
      ...(!retired && { category }),
      description: text("description"),
      serialNumber: text("serialNumber"),
      price: text("price"),
      division: text("division"),
      department: text("department"),
      warrantyEnds: text("warrantyEnds") || null,
      repairHistory: text("repairHistory"),
      attributes: mergeAttributes(
        specs.map((spec) => ({ label: spec.label, value: text(spec.name) })),
        parseAttributeLines(text("attributes")),
      ),
    });
  }

  const unitSelect = (name: string, options: string[], current: string) => (
    <select name={name} defaultValue={current}>
      <option value="">{t("Not specified")}</option>
      {withCurrent(options, current).map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );

  return (
    <form className="asset-form" onSubmit={submit}>
      <h3>{t(copy ? "New copy of the asset" : "Details")}</h3>
      <Field label={t("Name")}>
        <input
          name="name"
          defaultValue={asset.name}
          required
          minLength={2}
          maxLength={120}
        />
      </Field>
      <Field label={t("Code")}>
        <input
          name="sku"
          defaultValue={copy ? "" : asset.assetTag}
          required
          minLength={2}
          maxLength={48}
        />
      </Field>
      {!retired && (
        <Field label={t("Category")}>
          <select
            name="category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="laptop">{t("laptop")}</option>
            <option value="monitor">{t("monitor")}</option>
          </select>
        </Field>
      )}
      <Field label={t("Serial number")}>
        <input
          name="serialNumber"
          defaultValue={copy ? "" : asset.serialNumber}
          maxLength={100}
        />
      </Field>
      <Field label={t("Price")}>
        <input name="price" defaultValue={asset.price} maxLength={60} />
      </Field>
      <Field label={t("Division")}>
        {unitSelect("division", orgUnits.divisions, asset.division)}
      </Field>
      <Field label={t("Department")}>
        {unitSelect("department", orgUnits.departments, asset.department)}
      </Field>
      <DateField
        name="warrantyEnds"
        label={t("Warranty ends")}
        value={asset.warrantyEnds ?? ""}
      />
      <Field label={t("Repair history")}>
        <textarea
          name="repairHistory"
          rows={2}
          defaultValue={copy ? "" : asset.repairHistory}
          maxLength={2000}
        />
      </Field>
      {specs.map((spec) => (
        <Field label={t(spec.title)} key={spec.name}>
          <input
            name={spec.name}
            defaultValue={value(spec.label)}
            maxLength={200}
          />
        </Field>
      ))}
      <Field label={t("Additional characteristics")}>
        <textarea
          name="attributes"
          rows={2}
          placeholder={t("Name: value, one per line")}
          defaultValue={asset.attributes
            .filter((item) => !specLabels.has(item.label))
            .map((item) => `${item.label}: ${item.value}`)
            .join("\n")}
        />
      </Field>
      <Field label={t("Description")}>
        <textarea
          name="description"
          rows={3}
          defaultValue={asset.description}
          maxLength={1000}
        />
      </Field>
      {error && <FormError>{error}</FormError>}
      <div className="asset-form-actions">
        <Button
          type="button"
          variant="ghost"
          disabled={saving}
          onClick={onCancel}
        >
          {t("Cancel")}
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={saving}
          aria-busy={saving}
        >
          {t(copy ? "Create copy" : "Save")}
        </Button>
      </div>
    </form>
  );
}
