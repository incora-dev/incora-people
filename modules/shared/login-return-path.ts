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

// Only same-site paths: `/\evil.com` or `/\t/evil.com` are parsed by browsers
// as another host, so let the URL parser decide instead of string checks.
export function safeReturnPath(candidate: string | null | undefined) {
  if (!candidate?.startsWith("/")) return "/";
  const base = "https://return.invalid";
  const url = new URL(candidate, base);
  return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : "/";
}
