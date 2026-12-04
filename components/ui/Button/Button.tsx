import type { ComponentProps } from "react";

/**
 * Button class names, for elements that cannot be a <Button> (labels, links).
 * No client hooks, so server components can use it too.
 */
export type ButtonVariant =
  "primary" | "secondary" | "ghost" | "danger" | "icon";

export type ButtonStyleProps = {
  /** Visual style. `icon` is a square, icon-only button. Defaults to `ghost`. */
  variant?: ButtonVariant;
  /** Stretch to the full width of the container. */
  block?: boolean;
  /** Red text and icon on a light button (`ghost` or `icon`), for destructive actions. */
  tone?: "danger";
  className?: string;
};

/**
 * Class names for the shared button styles. Use it for elements that must not
 * be a <button> or a link (for example a <label> that opens a file picker).
 */
export function buttonClassName({
  variant = "ghost",
  block = false,
  tone,
  className,
}: ButtonStyleProps = {}) {
  return [
    variant === "icon" ? "icon-button" : `button ${variant}-button`,
    block ? "full-button" : "",
    tone === "danger" ? "button-tone-danger" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}

export type ButtonProps = ComponentProps<"button"> & ButtonStyleProps;

/** Shared action button. Keeps the native `type` default, as <button> does. */
export function Button({
  variant,
  block,
  tone,
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      className={buttonClassName({ variant, block, tone, className })}
    />
  );
}
