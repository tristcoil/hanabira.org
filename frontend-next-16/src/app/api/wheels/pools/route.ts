// Question pools for the home wheel's 回す spin. Prerendered at build time, so
// the sound-family and Mix-ups registries never ship in a client bundle.

import { spinPools } from "@/features/wheels/pools";

export const dynamic = "force-static";

export function GET() {
  return Response.json(spinPools());
}
