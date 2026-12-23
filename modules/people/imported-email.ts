// Former employees imported without an email get pf-<id>@former.invalid
// (scripts/lib/terminated-employee-import-sql.mjs); the app shows none.
export const IMPORTED_EMAIL_DOMAIN = "@former.invalid";

export const isImportedPlaceholderEmail = (email: string) =>
  email.endsWith(IMPORTED_EMAIL_DOMAIN);
