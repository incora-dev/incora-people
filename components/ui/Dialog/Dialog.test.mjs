import assert from "node:assert/strict";
import test from "node:test";
import { hasScrollableAncestor } from "./Dialog.tsx";

const node = (overflowY, scrollHeight, clientHeight, parentElement = null) => ({
  overflowY,
  scrollHeight,
  clientHeight,
  parentElement,
});
const overflowY = (element) => element.overflowY;

test("a touch inside a dialog body that overflows may scroll", () => {
  const body = node("auto", 900, 400);
  assert.equal(
    hasScrollableAncestor(node("visible", 20, 20, body), overflowY),
    true,
  );
});

test("a touch on the backdrop or on a body that fits is blocked", () => {
  const backdrop = node("visible", 800, 800);
  assert.equal(hasScrollableAncestor(backdrop, overflowY), false);
  // Overflow auto but nothing to scroll: the page would scroll instead.
  const shortBody = node("auto", 300, 300, backdrop);
  assert.equal(
    hasScrollableAncestor(node("visible", 20, 20, shortBody), overflowY),
    false,
  );
  // The locked page itself is not a scroll target.
  assert.equal(
    hasScrollableAncestor(node("hidden", 3000, 800), overflowY),
    false,
  );
  assert.equal(hasScrollableAncestor(null, overflowY), false);
});
