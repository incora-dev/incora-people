// Tailwind class names limited to the design tokens in app/styles/tokens.css; keep the lists in step with it.

/** Colour tokens, registered as --color-* in tokens.css: `text-muted`. */
export type Colors =
  | "incora-yellow"
  | "incora-yellow-light"
  | "incora-yellow-strong"
  | "incora-yellow-hover"
  | "incora-yellow-muted"
  | "incora-yellow-dark"
  | "incora-yellow-focus"
  | "black"
  | "muted"
  | "light-gray"
  | "surface"
  | "danger"
  | "neutral-bg"
  | "success-text"
  | "success-bg"
  | "error-text"
  | "info-text"
  | "info-bg";

/** Steps of --space-*: Tailwind's --spacing is 4px, so p-2 is 8px. */
export type Spacing = 0 | 0.5 | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 16;

/** The --radius-* scale, plus Tailwind's own none and full. */
export type BorderRadius =
  "none" | "xs" | "sm" | "md" | "lg" | "xl" | "pill" | "full";

export type BorderWidth = 0 | 2 | 4 | 8;

export type ColorOptions = `text-${Colors}`;
export type BGColorOptions = `bg-${Colors}`;
export type WidthOptions = `w-${Spacing}`;
export type HeightOptions = `h-${Spacing}`;
export type BorderRadiusOptions = `rounded-${BorderRadius}`;
export type BorderWidthOptions = "border" | `border-${BorderWidth}`;
export type BorderColorOptions = `border-${Colors}`;

/** Each side as Tailwind 4.2 names it: logical (ps, pbs) or physical (pl, pt). */
export type LogicalProperties<Prefix extends "m" | "p"> = {
  block?: `${Prefix}y-${Spacing}`;
  blockEnd?: `${Prefix}be-${Spacing}` | `${Prefix}b-${Spacing}`;
  blockStart?: `${Prefix}bs-${Spacing}` | `${Prefix}t-${Spacing}`;
  inline?: `${Prefix}x-${Spacing}`;
  inlineEnd?: `${Prefix}e-${Spacing}` | `${Prefix}r-${Spacing}`;
  inlineStart?: `${Prefix}s-${Spacing}` | `${Prefix}l-${Spacing}`;
};

export type MarginLogicalProperties = LogicalProperties<"m">;
export type PaddingLogicalProperties = LogicalProperties<"p">;

export type PaddingOptions = `p-${Spacing}` | PaddingLogicalProperties;
export type MarginOptions = `m-${Spacing}` | MarginLogicalProperties;
