import assert from "node:assert/strict";
import test from "node:test";
import { leaveCards } from "../modules/leave/cards.ts";

const type = (id, code) => ({
  id,
  code,
  name: code,
  color: "#000000",
  defaultAllowance: 20,
});
const balance = (leaveTypeId, year, allowance, used, adjustment = 0) => ({
  id: leaveTypeId * 10000 + year,
  leaveTypeId,
  code: "",
  name: "",
  year,
  allowance,
  used,
  adjustment,
});

test("builds vacation, sick and unpaid cards in display order", () => {
  const forecast = { current: {}, next: {} };
  const cards = leaveCards({
    currentYear: 2026,
    today: "2026-12-14",
    types: [
      type(3, "unpaid"),
      type(1, "vacation"),
      type(9, "other"),
      type(2, "sick"),
    ],
    balances: [
      balance(1, 2025, 99, 0),
      balance(1, 2026, 20, 5, 1.5),
      balance(3, 2026, 0, 4),
    ],
    requests: [],
    history: { "2026:3": { totalUsed: 4 } },
    years: [2025, 2026],
    forecasts: { 1: forecast },
  });
  assert.deepEqual(
    cards.map((card) => [card.type.code, card.value, card.forecast]),
    [
      ["vacation", 16.5, forecast],
      ["sick", 0, null],
      ["unpaid", 4, null],
    ],
  );
});
