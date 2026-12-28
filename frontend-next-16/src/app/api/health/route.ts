// Lightweight liveness endpoint used by the Docker healthcheck.
// curl http://localhost:3000/api/health
export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(JSON.stringify({ status: "ok" }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
