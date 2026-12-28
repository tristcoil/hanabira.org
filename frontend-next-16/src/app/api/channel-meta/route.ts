import { NextRequest } from 'next/server';

// In-memory cache (lives for the lifetime of the serverless instance / node process)
const CACHE = new Map<string, { data: any; ts: number }>();
const MAX_AGE_MS = 60 * 60 * 1000; // 1 hour

// Simple OG tag scraper for YouTube channel pages. Adds caching + timeout.
export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url');
  if (!url) {
    return new Response(JSON.stringify({ error: 'Missing url param' }), { status: 400 });
  }

  // Serve from cache if fresh
  const cached = CACHE.get(url);
  if (cached && Date.now() - cached.ts < MAX_AGE_MS) {
    return new Response(JSON.stringify(cached.data), {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=3600' }
    });
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000); // 3s timeout
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HanabiraBot/1.0)', 'Accept': 'text/html' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      return new Response(JSON.stringify({}), { status: 200 });
    }
    const html = await res.text();
    const ogImage = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
    const title = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
    const description = /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
    // Subscriber count may appear in structured data; attempt a loose regex.
    const subsMatch = /"simpleText":"([0-9.,]+) subscribers"/i.exec(html);
    const subscribers = subsMatch?.[1] ? `${subsMatch[1]} subscribers` : undefined;
    const data = { ogImage, title, description, subscribers };
    CACHE.set(url, { data, ts: Date.now() });
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Cache-Control': 'public, max-age=3600' }
    });
  } catch (e) {
    return new Response(JSON.stringify({}), { status: 200 });
  }
}
