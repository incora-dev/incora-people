export type EmployeeAsset = {
  id: number;
  name: string;
  assetTag: string;
  category: string;
  status: string;
  issuedOn: string | null;
  /** Set for assets the employee has handed back. */
  returnedOn: string | null;
  assignmentId: number | null;
};

/** YYYY-MM-DD… as DD.MM.YYYY, like the asset details window. */
export function formatDate(value: string) {
  return value.slice(0, 10).split("-").reverse().join(".");
}

/**
 * "tag · category · Issued 13.06.2025" for a held asset,
 * "tag · category · 13.06.2025 – 20.08.2025" for a returned one.
 */
export function assetLine(asset: EmployeeAsset, t: (key: string) => string) {
  const dates = asset.returnedOn
    ? asset.issuedOn
      ? `${formatDate(asset.issuedOn)} – ${formatDate(asset.returnedOn)}`
      : // Some imported past holders have no known issue date.
        `${t("Returned")} ${formatDate(asset.returnedOn)}`
    : asset.issuedOn && `${t("Issued")} ${formatDate(asset.issuedOn)}`;
  return [asset.assetTag, t(asset.category), dates].filter(Boolean).join(" · ");
}
