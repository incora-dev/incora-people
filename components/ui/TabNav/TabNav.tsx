import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { CountBadge } from "../CountBadge";

/** Underlined strip of navigation links. Works in server components. */
export function TabNav({ className, ...props }: ComponentProps<"nav">) {
  return (
    <nav {...props} className={["tabs", className].filter(Boolean).join(" ")} />
  );
}

type TabLinkOwnProps = {
  /** The link's page or section is shown: aria-current="page" and the underline. */
  current?: boolean;
  /** Small counter badge after the label. */
  count?: ReactNode;
};

type RoutedTabLinkProps = ComponentProps<typeof Link> & { native?: false };

type NativeTabLinkProps = ComponentProps<"a"> & {
  /** Render a plain <a>: hash links and full-page navigation. */
  native: true;
  href: string;
};

export type TabLinkProps = TabLinkOwnProps &
  (RoutedTabLinkProps | NativeTabLinkProps);

/** A link in a TabNav. */
export function TabLink({
  current = false,
  count,
  native,
  className,
  children,
  ...rest
}: TabLinkProps) {
  const shared = {
    className: [current ? "tab tab-active" : "tab", className]
      .filter(Boolean)
      .join(" "),
    "aria-current": current ? ("page" as const) : undefined,
  };
  const content = (
    <>
      {children}
      {count !== undefined && <CountBadge>{count}</CountBadge>}
    </>
  );
  if (native) {
    return (
      <a {...(rest as ComponentProps<"a">)} {...shared}>
        {content}
      </a>
    );
  }
  return (
    <Link {...(rest as ComponentProps<typeof Link>)} {...shared}>
      {content}
    </Link>
  );
}
