import type { ComponentProps } from "react";

import {
  buttonClassName,
  type ButtonStyleProps,
} from "@/components/ui/button-styles";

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
