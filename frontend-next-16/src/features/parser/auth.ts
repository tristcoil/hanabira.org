import { getTokens, makeAuthenticatedRequest, pickBestToken, type Tokens } from '@/utils/api';
import type { Method } from 'axios';

let cachedTokens: Tokens | null = null;
let lastFetch = 0;
const TTL_MS = 5 * 60 * 1000; // 5 minutes

export async function getTokensCached(): Promise<Tokens> {
  const now = Date.now();
  if (cachedTokens && now - lastFetch < TTL_MS) return cachedTokens;
  const tokens: Tokens = { idToken: '', accessToken: '' };
  try {
    await getTokens((t) => {
      // Normalize possible functional SetStateAction to a plain Tokens object
      const next = typeof t === 'function' ? (t as (prev: Tokens) => Tokens)(cachedTokens ?? tokens) : t;
      cachedTokens = next;
    });
  } catch {
    // Anonymous user (401 from /api/token) - proceed with empty tokens.
    // Endpoints that allow anonymous access (the free demo videos) still
    // work; everything else keeps failing server-side exactly as before.
    cachedTokens = tokens;
  }
  lastFetch = Date.now();
  return cachedTokens || tokens;
}

export async function makeAuthedRequest<T = any>(method: string, url: string, body?: any): Promise<T> {
  const tokens = await getTokensCached();
  const authToken = pickBestToken(tokens) || tokens.idToken;
  return makeAuthenticatedRequest(method as Method, url, authToken, body) as Promise<T>;
}
