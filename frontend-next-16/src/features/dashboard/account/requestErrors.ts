/**
 * Reading a refused request. makeAuthenticatedRequest throws an Error that
 * keeps the server's body on `responseData` and the status on `statusCode`
 * (not on `error`), so the server's own reason can reach the learner.
 */

/** The server's reason ({ error: "..." }), or null. */
export function serverReason(error: unknown): string | null {
  const body = (error as { responseData?: unknown } | null)?.responseData;
  const reason = body && typeof body === "object" ? (body as { error?: unknown }).error : null;
  return typeof reason === "string" && reason ? reason : null;
}

/** The HTTP status of a refused request, or null for a network failure. */
export function statusCode(error: unknown): number | null {
  const code = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof code === "number" ? code : null;
}
