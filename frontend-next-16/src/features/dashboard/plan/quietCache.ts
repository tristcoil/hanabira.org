"use client";

/**
 * The session cache (shared/cachedRequest) for llm-api reads that are not AI
 * use: limits and usage history. makeAuthenticatedRequest otherwise tells the
 * quota bar to refetch after every /llm-api/v1/ call. Same per-account rules
 * as the shared cache: a different account empties it on its first request.
 */

import { makeAuthenticatedRequest } from "@/utils/api";
import { createRequestCache, useCachedFrom, type CachedState, type UseCachedOptions } from "../shared/cachedRequest";

const quiet = createRequestCache((endpoint, token) => makeAuthenticatedRequest("GET", endpoint, token, undefined, false));

export function useQuietCached<T = unknown>(endpoint: string | null, options: UseCachedOptions<T> = {}): CachedState<T> {
  return useCachedFrom<T>(quiet, endpoint, options);
}
