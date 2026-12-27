/**
 * The account a JWT belongs to: its `sub` claim, or "" when the token cannot
 * be read. Device-local caches (the srsDue mirror, the known-words store, the
 * streak-repair check) stamp what they keep with it, so a value one learner
 * cached is never served to the next learner on a shared browser.
 */
export function tokenSubject(token: string | null | undefined): string {
  if (!token) return "";
  try {
    const payload = token.split(".")[1];
    if (!payload) return "";
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof claims?.sub === "string" ? claims.sub : "";
  } catch {
    return "";
  }
}
