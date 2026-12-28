// utils/api.ts

import axios, { Method } from 'axios';

// Simple in-flight de-duplication to prevent accidental double submissions
// Keyed by credential + method + endpoint + body. Never share a response across accounts.
const inflightRequests: Map<string, Promise<any>> = new Map();

// Stable stringify to ensure identical payloads generate identical keys
const stableStringify = (obj: unknown): string => {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return `[${obj.map((v) => stableStringify(v)).join(',')}]`;
  const entries = Object.entries(obj as Record<string, unknown>)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `"${k}":${stableStringify(v)}`);
  return `{${entries.join(',')}}`;
};

const makeKey = (method: Method, endpoint: string, data?: unknown) =>
  `${String(method).toUpperCase()}:${endpoint}:${stableStringify(data)}`;

/**
 * makeAuthenticatedRequest
 * A helper function to make authenticated API calls using axios.
 *
 * @param method - HTTP method (GET, POST, DELETE, etc.)
 * @param endpoint - API endpoint (relative to FLASK_BACKEND_URL)
 * @param token - Authorization token (e.g., ID token)
 * @param data - (Optional) Data to be sent in the request body
 * @param notifyQuota - (Optional) Whether to trigger quota refresh after request (default: true for /llm-api calls)
 * @returns The response data or throws an error
 */
export const makeAuthenticatedRequest = async (
  method: Method,
  endpoint: string,
  token: string,
  data?: unknown,
  notifyQuota?: boolean
) => {
  void notifyQuota; // kept for call-site compatibility; there are no quotas
  const key = JSON.stringify([token, makeKey(method, endpoint, data)]);
  
  // Define the backend URL inside the function
  //const FLASK_BACKEND_URL = process.env.NEXT_PUBLIC_FLASK_BACKEND_URL || 'http://localhost:5000';
  //const FLASK_BACKEND_URL = process.env.NEXT_PUBLIC_FLASK_BACKEND_URL;
  //const FLASK_BACKEND_URL = 'http://localhost:5100';

  try {
    // Return existing in-flight request if identical
    if (inflightRequests.has(key)) {
      return await inflightRequests.get(key)!;
    }

    const requestPromise = axios({
      method,
      //url: `${FLASK_BACKEND_URL}${endpoint}`,    // dev VM without containers
      url: endpoint, // Using the endpoint directly for all environments (dev and prod)
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      data,
    })
      .then((response) => response.data)
      .finally(() => {
        // Clean up in-flight map regardless of success/failure
        inflightRequests.delete(key);
      });

    inflightRequests.set(key, requestPromise);
    const dataOut = await requestPromise;
    return dataOut;
  } catch (err: unknown) {
    if (axios.isAxiosError(err)) {
      if (err.response) {
        // Server responded with a status other than 2xx
        console.error(`[API Error] ${method} ${endpoint} failed with status ${err.response.status}:`, err.response.data);
        
        // Extract error message from response
        const errorMsg = err.response.data?.error || err.response.data?.message || err.response.statusText;
        const apiError = new Error(`Request failed with status ${err.response.status}: ${errorMsg}`) as Error & { responseData?: Record<string, unknown>; statusCode?: number };
        apiError.statusCode = err.response.status;
        apiError.responseData = err.response.data;

        throw apiError;
      } else if (err.request) {
        // Request was made but no response received
        console.error(`[API Error] ${method} ${endpoint} - No response received:`, err.request);
        throw new Error('No response received from the server. Please check your internet connection.');
      } else {
        // Something else happened
        console.error(`[API Error] ${method} ${endpoint} - Error:`, err.message);
        throw new Error(`Error: ${err.message}`);
      }
    } else {
      // Non-Axios error
      console.error(`[API Error] ${method} ${endpoint} - Unknown error:`, err);
      throw new Error('An unexpected error occurred.');
    }
  }
};


// -------------------------------------------------------------------------- //

// Add this function to your existing api.ts file

/**
 * makeAuthenticatedFileUpload
 * A helper function to upload files with authentication using axios.
 *
 * @param endpoint - API endpoint
 * @param token - Authorization token (e.g., ID token)
 * @param file - File to be uploaded
 * @param additionalFormData - (Optional) Additional form data to include
 * @returns The response data or throws an error
 */
export const makeAuthenticatedFileUpload = async (
  endpoint: string,
  token: string,
  file: File,
  additionalFormData?: Record<string, string>
) => {
  try {
    // Create FormData object for file upload
    const formData = new FormData();
    formData.append('image', file);
    
    // Add any additional form data if provided
    if (additionalFormData) {
      Object.entries(additionalFormData).forEach(([key, value]) => {
        formData.append(key, value);
      });
    }

    const response = await axios({
      method: 'POST',
      url: endpoint,
      headers: {
        Authorization: `Bearer ${token}`,
        // Note: Don't set Content-Type here - axios will set it automatically with boundary for multipart/form-data
      },
      data: formData,
    });

    return response.data;
  } catch (err: unknown) {
    if (axios.isAxiosError(err)) {
      if (err.response) {
        // Server responded with a status other than 2xx
        throw new Error(`Request failed with status ${err.response.status}: ${err.response.data?.error || err.response.statusText}`);
      } else if (err.request) {
        // Request was made but no response received
        throw new Error('No response received from the server.');
      } else {
        // Something else happened
        throw new Error(`Error: ${err.message}`);
      }
    } else {
      // Non-Axios error
      throw new Error('An unexpected error occurred.');
    }
  }
};




// -------------------------------------------------------------------------- //

export interface Tokens {
    idToken: string;
    accessToken: string;
  }

// Self-hosted build: the token is a local placeholder (see app/api/token) that
// the backends ignore; any non-empty one will do.
export const pickBestToken = (t: Tokens): string => t.idToken || t.accessToken || '';

/**
 * getTokens
 * A helper function to fetch authentication tokens from the /api/token route and set them using setTokens.
 * Includes in-flight deduplication and a short TTL cache so multiple components
 * mounting simultaneously share a single network request.
 *
 * @param setTokens - React state setter function to update tokens
 * @throws An error if the request fails
 */
let _tokenCache: Tokens | null = null;
let _tokenCacheTime = 0;
let _tokenInflight: Promise<Tokens> | null = null;
const TOKEN_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
let _tokenCacheGeneration = 0;

/** Clear credentials when the signed-in identity changes in a live tab. */
export function invalidateTokenCache() {
  _tokenCacheGeneration += 1;
  _tokenCache = null;
  _tokenCacheTime = 0;
  _tokenInflight = null;
}

export async function fetchTokensCached(): Promise<Tokens> {
  const now = Date.now();
  if (_tokenCache && now - _tokenCacheTime < TOKEN_CACHE_TTL) {
    return _tokenCache;
  }
  if (_tokenInflight) {
    return _tokenInflight;
  }
  const generation = _tokenCacheGeneration;
  const request = (async () => {
    try {
      const res = await fetch('/api/token');
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Failed to fetch token, status: ${res.status} - ${errorText}`);
      }
      const data = await res.json();
      const tokens: Tokens = { idToken: data.idToken, accessToken: data.accessToken };
      if (generation === _tokenCacheGeneration) {
        _tokenCache = tokens;
        _tokenCacheTime = Date.now();
      }
      return tokens;
    } finally {
      if (generation === _tokenCacheGeneration) _tokenInflight = null;
    }
  })();
  _tokenInflight = request;
  return request;
}

/** Return credentials only when their signed-in subject matches the profile. */
export async function fetchTokenForPrincipal(principal: string): Promise<string> {
  const subject = (token: string): string | null => {
    try {
      const payload = token.split(".")[1];
      const parsed = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
      return typeof parsed.sub === "string" ? parsed.sub : null;
    } catch {
      return null;
    }
  };
  let token = pickBestToken(await fetchTokensCached());
  if (subject(token) !== principal) {
    invalidateTokenCache();
    token = pickBestToken(await fetchTokensCached());
  }
  if (!token || subject(token) !== principal) throw new Error("Could not verify the Classroom account");
  return token;
}

export const getTokens = async (
    setTokens: React.Dispatch<React.SetStateAction<Tokens>>,
  ) => {
    try {
      const tokens = await fetchTokensCached();
      setTokens(tokens);
    } catch (err: unknown) {
      // 401 is expected for unauthenticated users - suppress noise in logs
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('401')) {
        console.error('Error fetching tokens:', err);
      }
      throw err;
    }
  };

/**
 * fetchFurigana
 * Fetches furigana (ruby annotations) for Japanese text from the dictionary API.
 * This endpoint does not require authentication.
 *
 * @param text - Japanese text to convert to furigana
 * @returns Promise resolving to HTML string with <ruby> tags
 */
export const fetchFurigana = async (text: string): Promise<string> => {
  if (!text || !text.trim()) {
    return text;
  }

  try {
    const response = await axios.post(
      '/d-api/v1/convert/furigana',
      { text },
      {
        headers: {
          'Content-Type': 'application/json',
        },
      }
    );

    return response.data?.furigana || text;
  } catch (error) {
    console.error('Error fetching furigana:', error);
    return text; // Fallback to original text on error
  }
};
