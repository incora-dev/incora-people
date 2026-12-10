// Client navigation fetches `/page.rsc?_rsc=…`; returning there after sign-in
// would show the raw payload instead of the page.
export function loginReturnPath(requestUrl: URL) {
  const url = new URL(requestUrl);
  url.pathname = url.pathname.replace(/\.rsc$/, "");
  url.searchParams.delete("_rsc");
  // "Sign in" links on public pages request `/login.rsc` while signed out.
  if (url.pathname === "/login") return "/";
  return `${url.pathname}${url.search}`;
}
