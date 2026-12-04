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
import {
  fieldValidationMessage,
  fillMessage,
  isFirstInvalid,
} from "@/components/ui/field-validation";
import { FormError } from "@/components/ui/FormError";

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
