import { after } from "next/server";
import { getDb } from "@/src/db";
import { needsWorker, view, workOn } from "@/src/demo";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

/** The run as it stands. When it has work to do and nobody is on it, this same function becomes its worker. */
export async function GET(_: Request, { params }: Params) {
  const { id } = await params;
  const db = await getDb();
  const run = await view(db, id);
  if (!run) return Response.json({ error: "This run is not here any more." }, { status: 404 });
  if (needsWorker(run)) after(() => workOn(db, id));
  return Response.json(run, { headers: { "cache-control": "no-store" } });
}
