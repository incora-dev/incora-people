import Link from "next/link";
import type { ComponentProps } from "react";
import { buttonClassName, type ButtonStyleProps } from "../Button";
import { Tooltip } from "../Tooltip";

type RoutedLinkProps = ComponentProps<typeof Link> & { native?: false };

type NativeLinkProps = ComponentProps<"a"> & {
  /**
   * Render a plain <a> instead of a client-side route link: downloads, API
   * routes, exports, hash links and full-page navigation.
   */
  native: true;
  href: string;
};

export type LinkButtonProps = ButtonStyleProps & {
  /** Tooltip text; also the accessible name when aria-label is not set. */
  tooltip?: string;
} & (RoutedLinkProps | NativeLinkProps);

/** A link styled as a button. */
export function LinkButton({
  variant,
  block,
  tone,
  className,
  native,
  tooltip,
  ...rest
}: LinkButtonProps) {
  const classes = buttonClassName({ variant, block, tone, className });
  const link = native ? (
    <a
      aria-label={tooltip}
      {...(rest as ComponentProps<"a">)}
      className={classes}
    />
  ) : (
    <Link
      aria-label={tooltip}
      {...(rest as ComponentProps<typeof Link>)}
      className={classes}
    />
  );
  return tooltip ? <Tooltip text={tooltip}>{link}</Tooltip> : link;
}
