import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Self-hosted build: there is no login. The backends ignore the Authorization
// header and always act as the single local user. This returns a fixed,
// unsigned JWT-shaped placeholder so the existing fetch helpers keep working:
// several of them read the token's `sub` to scope device-local caches, so it
// carries the local user's id. It has no `exp`, so nothing tries to renew it.
const b64url = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const LOCAL_TOKEN = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: 'testUserId' })}.local`;

export async function GET() {
  return NextResponse.json({ idToken: LOCAL_TOKEN, accessToken: LOCAL_TOKEN });
}
