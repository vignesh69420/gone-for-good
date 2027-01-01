import { getDb } from "@/src/db";
import { rounds } from "@/src/evals";

export const dynamic = "force-dynamic";

/** Every round in full: what was wanted, what happened and the agent's reason, record by record. `?round=` and `?person=` narrow it. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const [round, person] = [searchParams.get("round"), searchParams.get("person")];
  const all = (await rounds(await getDb())).filter((r) => !round || r.batch === round).map((r) => ({ ...r, rows: r.rows.filter((x) => !person || x.person === person) }));
  return Response.json(all.filter((r) => r.rows.length > 0), { headers: { "cache-control": "no-store" } });
}
