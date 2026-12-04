import Link from "next/link";
import type { ComponentProps } from "react";
import {
  buttonClassName,
  type ButtonStyleProps,
} from "@/components/ui/Button/Button";

type RoutedLinkProps = ComponentProps<typeof Link> & { native?: false };

type NativeLinkProps = ComponentProps<"a"> & {
  /**
   * Render a plain <a> instead of a client-side route link: downloads, API
   * routes, exports, hash links and full-page navigation.
   */
  native: true;
  href: string;
};

export type LinkButtonProps = ButtonStyleProps &
  (RoutedLinkProps | NativeLinkProps);

/** A link styled as a button. */
export function LinkButton({
  variant,
  block,
  tone,
  className,
  native,
  ...rest
}: LinkButtonProps) {
  const classes = buttonClassName({ variant, block, tone, className });
  if (native) {
    return <a {...(rest as ComponentProps<"a">)} className={classes} />;
  }
  return (
    <Link {...(rest as ComponentProps<typeof Link>)} className={classes} />
  );
}
