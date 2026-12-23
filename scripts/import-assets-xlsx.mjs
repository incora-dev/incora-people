#!/usr/bin/env node
// Converts an asset register export (.xlsx) into SQL for the LOCAL database.
//
//   node scripts/import-assets-xlsx.mjs <export.xlsx> <output.sql> [categories]
//   npm run build
//   npx wrangler d1 execute incora-people --local \
//     --persist-to "$PWD/.wrangler/state" --file <output.sql> \
//     -c dist/server/wrangler.json
//
// categories: comma-separated register categories to import (default
// "Ноутбук,Монітор"; add "Списано" to import write-offs as retired). Rows are
// upserted by asset code; on re-import status and holder already managed in
// the app are kept (see scripts/lib/asset-import-sql.mjs). The holder is linked
// to an employee when the name matches exactly; otherwise the name is kept as
// text. The export contains real people's data: keep the input and the
// generated SQL out of the repository and never run them against --remote.
import { writeFileSync } from "node:fs";
import { buildAssetImportSql } from "./lib/asset-import-sql.mjs";
import { readSheet } from "./lib/xlsx.mjs";

const [input, output, categoryArg = "Ноутбук,Монітор"] = process.argv.slice(2);
if (!input || !output) {
  console.error(
    "Usage: node scripts/import-assets-xlsx.mjs <export.xlsx> <output.sql> [categories]",
  );
  process.exit(1);
}
const wanted = new Set(categoryArg.split(",").map((item) => item.trim()));
const [header, ...body] = readSheet(input);
const { sql, counts } = buildAssetImportSql(header, body, wanted);
writeFileSync(output, `${sql}\n`);
const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
console.log(`Wrote ${total} assets to ${output}:`, JSON.stringify(counts));
