import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { COLORS, RADII, SPACING } from "../components/ui/tailwind-types.ts";

const tokens = readFileSync(
  new URL("../app/styles/tokens.css", import.meta.url),
  "utf8",
);
const names = (pattern) =>
  [...tokens.matchAll(pattern)].map((match) => match[1]);

test("tailwind types list exactly the colour, radius and spacing tokens", () => {
  assert.deepEqual(
    [...COLORS].sort(),
    names(/^\s*--color-([a-z0-9-]+):/gm).sort(),
  );
  assert.deepEqual(
    [...RADII].sort(),
    names(/^\s*--radius-([a-z0-9-]+):/gm).sort(),
  );
  const spacing = names(/^\s*--space-([0-9-]+):/gm).map((step) =>
    Number(step.replace("-", ".")),
  );
  assert.deepEqual([0, ...spacing], [...SPACING]);
});
