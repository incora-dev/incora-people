import type { ComponentProps } from "react";

/** Error message for a form or a field, announced to screen readers. */
export function FormError({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      role="alert"
      {...props}
      className={className ? `form-error ${className}` : "form-error"}
    />
  );
}
