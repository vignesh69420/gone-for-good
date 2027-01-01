import { getDb } from "@/src/db";
import { rounds } from "@/src/evals";

export const dynamic = "force-dynamic";

/** Every round in full: what was wanted, what happened and the agent's reason, record by record. */
export async function GET() {
  return Response.json(await rounds(await getDb()), { headers: { "cache-control": "no-store" } });
}
