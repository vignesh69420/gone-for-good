import { getDb } from "@/src/db";
import { mark } from "@/src/demo";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const marked = await mark(await getDb(), (await params).id);
  return marked ? Response.json(marked, { headers: { "cache-control": "no-store" } }) : Response.json({ error: "The key opens when the run is over." }, { status: 409 });
}
