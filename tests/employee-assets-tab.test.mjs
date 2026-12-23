import assert from "node:assert/strict";
import test from "node:test";
import { assetLine } from "../components/assets/employee-asset-line.ts";

const t = (key) => ({ laptop: "Ноутбук", Issued: "Видано" })[key] ?? key;
const asset = (dates) => ({
  id: 1,
  name: "MacBook Air",
  assetTag: "023",
  category: "laptop",
  status: "assigned",
  assignmentId: null,
  issuedOn: null,
  returnedOn: null,
  ...dates,
});

test("profile asset rows show the issue date, or the issue and return dates", () => {
  assert.equal(
    assetLine(asset({ issuedOn: "2025-04-28" }), t),
    "023 · Ноутбук · Видано 28.04.2025",
  );
  assert.equal(
    assetLine(asset({ issuedOn: "2025-01-23", returnedOn: "2025-04-30" }), t),
    "023 · Ноутбук · 23.01.2025 – 30.04.2025",
  );
  assert.equal(
    assetLine(asset({ returnedOn: "2025-04-30" }), t),
    "023 · Ноутбук · Returned 30.04.2025",
  );
  assert.equal(assetLine(asset({}), t), "023 · Ноутбук");
});
