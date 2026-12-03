/**
 * Keyboard index math for tab strips and segmented controls (roving focus).
 * Plain TypeScript with no JSX, so node tests can import it.
 */

/**
 * Index of the item that a key press moves to, or `null` when the key does
 * not move. Arrows wrap around; Home and End jump to the first and last item.
 * Up and Down arrows move like Left and Right, as radio groups expect, unless
 * `orientation` is "horizontal" (tab strips), where they keep scrolling the page.
 */
export function rovingIndex(
  key: string,
  current: number,
  count: number,
  orientation: "horizontal" | "both" = "both",
): number | null {
  if (count <= 0) return null;
  const from = current >= 0 && current < count ? current : 0;
  const vertical = orientation === "both";
  switch (key) {
    case "ArrowRight":
      return (from + 1) % count;
    case "ArrowLeft":
      return (from - 1 + count) % count;
    case "ArrowDown":
      return vertical ? (from + 1) % count : null;
    case "ArrowUp":
      return vertical ? (from - 1 + count) % count : null;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
