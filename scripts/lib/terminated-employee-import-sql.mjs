// Builds SQL that adds former employees from a PeopleForce export. Used by
// scripts/import-terminated-employees-xlsx.mjs; kept free of file I/O so it
// can be tested.
//
// - Every row becomes an inactive employee with an employee_terminations
//   record. Termination type and reasons stay empty. A person without an
//   email gets a placeholder that the app hides (IMPORTED_EMAIL_DOMAIN).
// - A row is skipped when an employee with the same email, or the same name
//   and birth date, already exists, so re-running the file adds nothing.
//   Terminations and history go only to employees this run inserted (tracked
//   in a staging table that the file drops at the end).
// - A row that is neither inserted nor already present (e.g. its department
//   exists but is inactive) stops the file with CHECK row_not_imported.
// - Missing divisions, departments, positions, levels and employment types are
//   added to the dictionaries; existing ones are matched by name.

export const IMPORT_ACTOR = "peopleforce-import";
// Same value as modules/people/imported-email.ts.
export const IMPORTED_EMAIL_DOMAIN = "@former.invalid";

const columns = {
  peopleForceId: "PeopleForce ID",
  code: "Ідентифікатор працівника",
  firstName: "Ім'я",
  lastName: "Прізвище",
  email: "Електронна пошта",
  phone: "Мобільний телефон",
  birthDate: "Дата народження",
  level: "Рівень",
  jobTitle: "Посада",
  department: "Департамент",
  division: "Підрозділ",
  location: "Локація",
  employmentType: "Тип роботи",
  startDate: "Дата початку",
  probationEnd: "Випр. термін закінчується",
  lastWorkingDay: "Дата звільнення",
  managerName: "Менеджер",
};

// PeopleForce work types → employment_types labels.
const employmentTypes = {
  "Повна зайнятість": "Full-time",
  "Неповна зайнятість": "Part-time",
};

const q = (value) =>
  value === null || value === undefined || value === ""
    ? "NULL"
    : `'${String(value).replaceAll("'", "''")}'`;
const dictionaryValue = (label) => label.toLocaleLowerCase("uk-UA");

/** Excel serial day (e.g. "45702") or an ISO date → YYYY-MM-DD. */
export function toIsoDate(raw) {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const serial = Number(raw);
  if (!Number.isFinite(serial)) throw new Error(`Unrecognised date: ${raw}`);
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function parseRows(header, body) {
  const index = {};
  for (const [key, name] of Object.entries(columns)) {
    index[key] = header.indexOf(name);
    if (index[key] < 0) throw new Error(`Missing column: ${name}`);
  }
  return body
    .filter((cells) => cells.some(Boolean))
    .map((cells, rowIndex) => {
      const get = (key) => (cells[index[key]] ?? "").trim();
      const row = {
        peopleForceId: get("peopleForceId"),
        code: get("code") || null,
        firstName: get("firstName"),
        lastName: get("lastName"),
        email:
          get("email").toLowerCase() ||
          `pf-${get("peopleForceId")}${IMPORTED_EMAIL_DOMAIN}`,
        phone: get("phone") || null,
        birthDate: toIsoDate(get("birthDate")),
        level: get("level") || null,
        jobTitle: get("jobTitle"),
        department: get("department"),
        division: get("division"),
        location: get("location"),
        employmentType:
          employmentTypes[get("employmentType")] || get("employmentType"),
        startDate: toIsoDate(get("startDate")),
        probationEnd: toIsoDate(get("probationEnd")),
        lastWorkingDay: toIsoDate(get("lastWorkingDay")),
        managerName: get("managerName") || null,
      };
      for (const key of [
        "peopleForceId",
        "firstName",
        "lastName",
        "jobTitle",
        "department",
        "division",
        "location",
        "employmentType",
        "startDate",
        "lastWorkingDay",
      ])
        if (!get(key))
          throw new Error(`Row ${rowIndex + 2}: ${columns[key]} is empty.`);
      return row;
    });
}

/** Same email, or same name and birth date (only when the date is known). */
function sameEmployee(row) {
  const byEmail = `lower(email) = ${q(row.email)}`;
  return row.birthDate
    ? `(${byEmail} OR (lower(first_name) = lower(${q(row.firstName)}) AND lower(last_name) = lower(${q(row.lastName)}) AND birth_date = ${q(row.birthDate)}))`
    : `(${byEmail})`;
}

const STAGING = "_peopleforce_import";

function dictionarySql(rows) {
  const statements = [];
  const divisions = [...new Set(rows.map((row) => row.division))];
  for (const name of divisions)
    statements.push(
      `INSERT INTO org_units (type, name, parent_id) SELECT 'division', ${q(name)}, (SELECT id FROM org_units WHERE type = 'company' ORDER BY id LIMIT 1) WHERE NOT EXISTS (SELECT 1 FROM org_units WHERE type = 'division' AND name = ${q(name)});`,
    );
  const departments = new Map();
  for (const row of rows)
    if (!departments.has(row.department))
      departments.set(row.department, row.division);
  for (const [name, division] of departments)
    statements.push(
      `INSERT INTO org_units (type, name, parent_id) SELECT 'department', ${q(name)}, (SELECT id FROM org_units WHERE type = 'division' AND name = ${q(division)} ORDER BY id LIMIT 1) WHERE NOT EXISTS (SELECT 1 FROM org_units WHERE type = 'department' AND name = ${q(name)});`,
    );
  for (const [kind, key] of [
    ["position", "jobTitle"],
    ["level", "level"],
  ])
    for (const label of new Set(rows.map((row) => row[key]).filter(Boolean)))
      statements.push(
        `INSERT OR IGNORE INTO reference_values (kind, value, label) VALUES ('${kind}', ${q(dictionaryValue(label))}, ${q(label)});`,
      );
  for (const label of new Set(rows.map((row) => row.employmentType)))
    statements.push(
      `INSERT OR IGNORE INTO employment_types (value, label) VALUES (${q(dictionaryValue(label))}, ${q(label)});`,
    );
  return statements;
}

function employeeSql(row) {
  const level = row.level ? q(dictionaryValue(row.level)) : "NULL";
  // The manager is linked only when exactly one employee has that name.
  const managerId = row.managerName
    ? `(SELECT CASE WHEN COUNT(*) = 1 THEN MIN(id) END FROM employees WHERE first_name || ' ' || last_name = ${q(row.managerName)})`
    : "NULL";
  const inserted = `SELECT employee_id FROM ${STAGING} WHERE peopleforce_id = ${q(row.peopleForceId)}`;
  const history = (date, status, reason) =>
    `INSERT INTO employment_history (employee_id, effective_date, job_title, department, division, team, level, location, manager_id, employment_type, status, change_reason) SELECT id, ${date}, job_title, department, division, team, level, location, manager_id, employment_type, '${status}', '${reason}' FROM employees WHERE id IN (${inserted});`;
  return [
    `INSERT INTO employees (employee_code, first_name, last_name, email, phone, birth_date, job_title, department, division, level, location, manager_name, manager_id, employment_type, status, start_date, probation_end, division_unit_id, department_unit_id, position_value_id, level_value_id, employment_type_id)
SELECT ${q(row.code)}, ${q(row.firstName)}, ${q(row.lastName)}, ${q(row.email)}, ${q(row.phone)}, ${q(row.birthDate)}, position.label, department.name, division.name, level.label, ${q(row.location)}, ${q(row.managerName)}, ${managerId}, employment_type.label, 'inactive', ${q(row.startDate)}, ${q(row.probationEnd)}, division.id, department.id, position.id, level.id, employment_type.id
FROM org_units division
JOIN org_units department ON department.type = 'department' AND department.name = ${q(row.department)} AND department.active = 1
JOIN reference_values position ON position.kind = 'position' AND position.value = ${q(dictionaryValue(row.jobTitle))} AND position.active = 1
JOIN employment_types employment_type ON employment_type.value = ${q(dictionaryValue(row.employmentType))} AND employment_type.active = 1
LEFT JOIN reference_values level ON level.kind = 'level' AND level.value = ${level} AND level.active = 1
WHERE division.type = 'division' AND division.name = ${q(row.division)} AND division.active = 1
  AND NOT EXISTS (SELECT 1 FROM employees WHERE ${sameEmployee(row)})
LIMIT 1;`,
    // changes() is the employee insert above: 1 when this run added the row.
    // iif, not CASE: wrangler's file splitter only ends CASE at "END " or "END;".
    `INSERT INTO ${STAGING} (peopleforce_id, employee_id, present) SELECT ${q(row.peopleForceId)}, iif(changes() = 1, last_insert_rowid(), NULL), EXISTS (SELECT 1 FROM employees WHERE ${sameEmployee(row)});`,
    history("start_date", "active", "Employee created"),
    history(q(row.lastWorkingDay), "inactive", "Employment ended:"),
    `INSERT INTO employee_terminations (employee_id, last_working_day, terminated_by_email) SELECT employee_id, ${q(row.lastWorkingDay)}, '${IMPORT_ACTOR}' FROM ${STAGING} WHERE peopleforce_id = ${q(row.peopleForceId)} AND employee_id IS NOT NULL;`,
  ];
}

export function buildTerminatedEmployeeImportSql(header, body) {
  const rows = parseRows(header, body);
  const keys = new Set();
  for (const row of rows) {
    const rowKeys = [`email ${row.email}`];
    if (row.birthDate)
      rowKeys.push(
        `person ${row.firstName} ${row.lastName} ${row.birthDate}`.toLowerCase(),
      );
    for (const key of rowKeys) {
      if (keys.has(key)) throw new Error(`Duplicate in the file: ${key}`);
      keys.add(key);
    }
  }
  const statements = [
    `DROP TABLE IF EXISTS ${STAGING};`,
    `CREATE TABLE ${STAGING} (peopleforce_id TEXT PRIMARY KEY, employee_id INTEGER, present INTEGER NOT NULL, CONSTRAINT row_not_imported CHECK (present = 1));`,
    ...dictionarySql(rows),
    ...rows.flatMap(employeeSql),
    `DROP TABLE ${STAGING};`,
  ];
  return { sql: statements.join("\n"), count: rows.length };
}
