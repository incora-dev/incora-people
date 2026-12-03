import type { ComponentProps } from "react";

import { chipTone, type ChipTone } from "@/components/ui/chip-tone";

export { chipTone, type ChipTone };

export type ChipProps = ComponentProps<"span"> & {
  /** Colour of the chip. Wins over `status`. Without both it is neutral grey. */
  tone?: ChipTone;
  /** Domain status; picks the tone through `chipTone()` when `tone` is not set. */
  status?: string | null;
};

/** Small coloured pill for statuses, states and short labels. */
export function Chip({ tone, status, className, ...props }: ChipProps) {
  const resolved = tone ?? chipTone(status);
  return (
    <span
      {...props}
      className={["chip", resolved && `chip-${resolved}`, className]
        .filter(Boolean)
        .join(" ")}
    />
  );
}
