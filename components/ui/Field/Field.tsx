"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react";

import { useI18n } from "@/components/LocaleProvider";
import { FormError } from "@/components/ui/FormError/FormError";

/**
 * Picks the message for a control the browser marked invalid. Returns an
 * English key for `t()` and the values to put into its `{placeholders}`.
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

export type FieldProps = ComponentProps<"div"> & {
  /** Field name shown above the control. A required control adds a red asterisk. */
  label: ReactNode;
};

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function describedBy(control: Control, errorId: string, add: boolean) {
  const ids = (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter((id) => id && id !== errorId);
  if (add) ids.push(errorId);
  if (ids.length) control.setAttribute("aria-describedby", ids.join(" "));
  else control.removeAttribute("aria-describedby");
}

/**
 * Form field: name above its control and, when the browser rejects the value,
 * our own error under it instead of the browser's tooltip.
 */
export function Field({ label, className, children, ...props }: FieldProps) {
  const { t } = useI18n();
  const errorId = `${useId()}-error`;
  const [error, setError] = useState("");
  const controlRef = useRef<Control | null>(null);

  function show(control: Control) {
    const { key, values } = fieldValidationMessage(control);
    setError(
      control.validity.customError
        ? control.validationMessage
        : fillMessage(t(key), values),
    );
    control.setAttribute("aria-invalid", "true");
    describedBy(control, errorId, true);
  }

  function clear(control: Control) {
    setError("");
    control.removeAttribute("aria-invalid");
    describedBy(control, errorId, false);
  }

  function revalidate(control: Control) {
    if (control.validity.valid) clear(control);
    else show(control);
  }

  function onInvalid(event: FormEvent<HTMLLabelElement>) {
    const control = event.target as Control;
    if (!("validity" in control)) return;
    event.preventDefault(); // hides the browser tooltip; submission stays blocked
    controlRef.current = control;
    show(control);
    // Without the tooltip the browser no longer focuses the first bad field.
    if (isFirstInvalid(control)) control.focus();
  }

  function onEdit(event: FormEvent<HTMLLabelElement>) {
    const control = event.target as Control;
    if (error && "validity" in control) revalidate(control);
  }

  // Values set from state (step buttons, resets) fire no input event.
  useEffect(() => {
    const control = controlRef.current;
    if (error && control) revalidate(control);
  });

  useEffect(() => {
    const control = controlRef.current;
    const form = control?.form;
    if (!error || !control || !form) return;
    const onReset = () => clear(control);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [error]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div {...props} className={className ? `field ${className}` : "field"}>
      <label
        className="field-body"
        onInvalidCapture={onInvalid}
        onInputCapture={onEdit}
        onChangeCapture={onEdit}
      >
        <span className="field-label">{label}</span>
        {children}
      </label>
      {/* No alert role: a failed submit would read every error at once.
          Focus lands on the first bad field, which describes its error. */}
      {error && (
        <FormError id={errorId} role={undefined}>
          {error}
        </FormError>
      )}
    </div>
  );
}
