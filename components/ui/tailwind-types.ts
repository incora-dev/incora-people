// Tailwind class names limited to the design tokens in app/styles/tokens.css; tests/tailwind-types.test.mjs keeps the lists in step with it.
// Write whole class names in source (`rounded-md`, not `rounded-${size}`): Tailwind only generates classes it finds written out.

/** Colour tokens, registered as --color-* in tokens.css: `text-muted`. */
export const COLORS = [
  "incora-yellow",
  "incora-yellow-light",
  "incora-yellow-strong",
  "incora-yellow-hover",
  "incora-yellow-muted",
  "incora-yellow-dark",
  "incora-yellow-focus",
  "black",
  "muted",
  "light-gray",
  "surface",
  "danger",
  "neutral-bg",
  "success-text",
  "success-bg",
  "error-bg",
  "error-text",
  "info-text",
  "info-bg",
] as const;
export type Colors = (typeof COLORS)[number];

/** Steps of --space-*: Tailwind's --spacing is 4px, so p-2 is 8px. */
export const SPACING = [0, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16] as const;
export type Spacing = (typeof SPACING)[number];

/** The --radius-* scale. */
export const RADII = ["xs", "sm", "md", "lg", "xl", "pill"] as const;
/** Plus Tailwind's own none and full. */
export type BorderRadius = (typeof RADII)[number] | "none" | "full";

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
