#!/usr/bin/env node
// Converts a PeopleForce export of former employees (.xlsx) into SQL for the
// LOCAL database.
//
//   node scripts/import-terminated-employees-xlsx.mjs <export.xlsx> <output.sql>
//   npm run build
//   npx wrangler d1 execute incora-people --local \
//     --persist-to "$PWD/.wrangler/state" --file <output.sql> \
//     -c dist/server/wrangler.json
//
// Needs migration 0089. Rows are added as inactive employees with a
// termination record (see scripts/lib/terminated-employee-import-sql.mjs).
// The export contains real people's data: keep the input and the generated
// SQL out of the repository and never run them against --remote without
// explicit approval.
import { writeFileSync } from "node:fs";
import { buildTerminatedEmployeeImportSql } from "./lib/terminated-employee-import-sql.mjs";
import { readSheet } from "./lib/xlsx.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error(
    "Usage: node scripts/import-terminated-employees-xlsx.mjs <export.xlsx> <output.sql>",
  );
  process.exit(1);
}
const [header, ...body] = readSheet(input);
const { sql, count } = buildTerminatedEmployeeImportSql(header, body);
writeFileSync(output, `${sql}\n`);
console.log(`Wrote ${count} former employees to ${output}.`);
