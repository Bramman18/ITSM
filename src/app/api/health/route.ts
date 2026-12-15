import { connection } from "next/server";
import { db } from "@/server/db";

/**
 * GET /api/health — liveness and database readiness.
 * Used by Docker/ECS health checks and post-deployment smoke tests.
 * Deliberately exposes no version or configuration details.
 */
export async function GET() {
  await connection(); // always evaluate at request time

  let database: "ok" | "unavailable" = "ok";
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    database = "unavailable";
  }

  const healthy = database === "ok";
  return Response.json(
    { status: healthy ? "ok" : "degraded", checks: { database }, time: new Date().toISOString() },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
