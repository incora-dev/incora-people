/** Inserts a project with the next numeric code (001, 002, …); legacy
 * letter codes are ignored. Binds: name, start date, end date. */
export const CREATE_PROJECT_SQL = `INSERT INTO time_projects (name, code, start_date, end_date)
SELECT ?, printf('%03d', COALESCE(MAX(CAST(code AS INTEGER)), 0) + 1), ?, ?
FROM time_projects WHERE code GLOB '[0-9]*' AND code NOT GLOB '*[^0-9]*'
RETURNING id, code`;
