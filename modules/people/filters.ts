import type { EmployeeDirectoryItem } from "@/modules/people/types";
import { tenureYears } from "@/modules/people/tenure";

export type PeopleFilterKey =
  | "position"
  | "department"
  | "division"
  | "team"
  | "workMode"
  | "level"
  | "tenure"
  | "includeTechnology"
  | "excludeTechnology"
  | "dismissalDate";

/** One selected value per filter. */
export type PeopleFilters = Partial<Record<PeopleFilterKey, string>>;
export type PeopleFilterGroup = { key: PeopleFilterKey; options: string[] };

type FilterEmployee = Pick<
  EmployeeDirectoryItem,
  | "jobTitle"
  | "department"
  | "division"
  | "team"
  | "workMode"
  | "level"
  | "technologies"
  | "startDate"
  | "status"
  | "lastWorkingDay"
>;

const basicFilters: PeopleFilterKey[] = ["position", "department", "division"];
const extendedFilters: PeopleFilterKey[] = [
  ...basicFilters,
  "team",
  "workMode",
  "level",
  "tenure",
  "includeTechnology",
  "excludeTechnology",
];
const tenureRanges = ["under-1", "1-3", "3-5", "5-plus"];

/** A period is stored as "from..to" (ISO dates); either side may be empty. */
export function parsePeriod(value: string) {
  const [from = "", to = ""] = value.split("..");
  return { from, to };
}

/** Employees and managers filter by position, department and division only. */
export function peopleFilterKeys(role: string): PeopleFilterKey[] {
  // Termination data is loaded for Super Admin only.
  if (role === "super_admin") return [...extendedFilters, "dismissalDate"];
  return role === "hr_admin" ? extendedFilters : basicFilters;
}

/** The filters a role may use, each with the values present in the list. */
export function buildPeopleFilterGroups(
  role: string,
  employees: FilterEmployee[],
): PeopleFilterGroup[] {
  return peopleFilterKeys(role).map((key) => ({
    key,
    options:
      key === "dismissalDate"
        ? []
        : key === "workMode"
          ? ["office", "remote"]
          : key === "tenure"
            ? tenureRanges
            : distinct(employees.flatMap((employee) => values(employee, key))),
  }));
}

export function matchesPeopleFilters(
  employee: FilterEmployee,
  filters: PeopleFilters,
  today: string,
) {
  return Object.entries(filters).every(([key, value]) => {
    if (key === "tenure")
      return matchesTenureRange(tenureYears(employee, today), value);
    if (key === "dismissalDate") {
      const { from, to } = parsePeriod(value);
      const date = employee.status === "inactive" && employee.lastWorkingDay;
      return !!date && (!from || date >= from) && (!to || date <= to);
    }
    const actual = values(employee, key as PeopleFilterKey).map(lower);
    const included = actual.includes(lower(value));
    return key === "excludeTechnology" ? !included : included;
  });
}

function values(employee: FilterEmployee, key: PeopleFilterKey): string[] {
  if (key === "includeTechnology" || key === "excludeTechnology")
    return (employee.technologies ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  const value = {
    position: employee.jobTitle,
    department: employee.department,
    division: employee.division,
    team: employee.team,
    workMode: employee.workMode,
    level: employee.level,
    tenure: null,
    dismissalDate: null,
  }[key];
  return value ? [value] : [];
}

/** Matching ignores case, so "React" and "react" are one value. */
function distinct(items: string[]) {
  const byKey = new Map<string, string>();
  for (const item of items)
    if (!byKey.has(lower(item))) byKey.set(lower(item), item);
  return [...byKey.values()].sort((left, right) => left.localeCompare(right));
}

function lower(value: string) {
  return value.toLowerCase();
}

function matchesTenureRange(years: number, range: string) {
  if (years < 0) return false;
  if (range === "under-1") return years < 1;
  if (range === "1-3") return years >= 1 && years < 3;
  if (range === "3-5") return years >= 3 && years < 5;
  return years >= 5;
}
