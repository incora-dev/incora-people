/**
 * Picks the message for a control the browser marked invalid. Plain TypeScript
 * with no JSX, so tests can import it. Returns an English key for `t()` and
 * the values to put into its `{placeholders}`.
 */
export type ValidatedControl = {
  type?: string;
  min?: string;
  max?: string;
  minLength?: number;
  validity: Pick<
    ValidityState,
    | "valueMissing"
    | "typeMismatch"
    | "rangeUnderflow"
    | "rangeOverflow"
    | "tooShort"
  >;
};

export type FieldMessage = { key: string; values?: Record<string, string> };

export function fieldValidationMessage(
  control: ValidatedControl,
): FieldMessage {
  const { type = "", validity } = control;
  if (validity.valueMissing) {
    if (type === "file") return { key: "Choose a file." };
    if (type.startsWith("select")) return { key: "Choose a value." };
    return { key: "Required field." };
  }
  if (validity.typeMismatch && type === "email")
    return { key: "Invalid email." };
  if (validity.typeMismatch && type === "url") return { key: "Invalid link." };
  if (validity.rangeUnderflow)
    return {
      key: "Minimum {min}.",
      values: { min: control.min ?? "" },
    };
  if (validity.rangeOverflow)
    return {
      key: "Maximum {max}.",
      values: { max: control.max ?? "" },
    };
  if (validity.tooShort)
    return {
      key: "At least {count} characters.",
      values: { count: String(control.minLength ?? "") },
    };
  return { key: "Invalid value." };
}

/** Puts `values` into the translated text: "{min}" → "1". */
export function fillMessage(text: string, values: Record<string, string> = {}) {
  return text.replace(
    /\{(\w+)\}/g,
    (match, name: string) => values[name] ?? match,
  );
}

type FormControl = {
  form: HTMLFormElement | null;
  willValidate?: boolean;
  validity?: { valid: boolean };
};

/**
 * True when `control` is the first control of its form that fails validation:
 * the one the browser would focus if we did not replace its tooltip.
 */
export function isFirstInvalid(control: FormControl) {
  const first = Array.from(control.form?.elements ?? []).find((element) => {
    const candidate = element as unknown as FormControl;
    return candidate.willValidate && candidate.validity?.valid === false;
  });
  return !first || (first as unknown) === control;
}
