/**
 * Characteristics with their own field, by asset category. Values are stored as
 * item attributes under `label` (the labels the register import writes);
 * `title` is the translation key shown in the asset window.
 */
export const ASSET_SPEC_FIELDS = [
  {
    name: "specModel",
    label: "Модель",
    title: "Model",
    categories: ["laptop", "monitor"],
  },
  {
    name: "specYear",
    label: "Рік",
    title: "Release year",
    categories: ["laptop", "monitor"],
  },
  {
    name: "specDiagonal",
    label: "Діагональ",
    title: "Screen diagonal",
    categories: ["laptop", "monitor"],
  },
  {
    name: "specProcessor",
    label: "Процесор",
    title: "Processor",
    categories: ["laptop"],
  },
  {
    name: "specMemory",
    label: "Пам’ять",
    title: "RAM",
    categories: ["laptop"],
  },
  { name: "specSsd", label: "SSD", title: "SSD", categories: ["laptop"] },
] as const;

export function assetSpecFields(category: string) {
  return ASSET_SPEC_FIELDS.filter((spec) =>
    (spec.categories as readonly string[]).includes(category),
  );
}

/** Parses "Label: value" lines into item characteristics. */
export function parseAttributeLines(text: string) {
  return text
    .split("\n")
    .map((line) => {
      const separator = line.indexOf(":");
      return separator < 0
        ? null
        : {
            label: line.slice(0, separator).trim(),
            value: line.slice(separator + 1).trim(),
          };
    })
    .filter((item): item is { label: string; value: string } =>
      Boolean(item?.label && item.value),
    );
}

/** Dedicated fields win over the same label typed in the free text. */
export function mergeAttributes(
  fields: { label: string; value: string }[],
  extra: { label: string; value: string }[],
) {
  const labels = new Set(fields.map((item) => item.label));
  return [
    ...fields.filter((item) => item.value),
    ...extra.filter((item) => !labels.has(item.label)),
  ];
}
