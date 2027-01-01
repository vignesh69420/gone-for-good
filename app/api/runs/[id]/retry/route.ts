import { retry } from "@/src/agent/run";
import { getDb } from "@/src/db";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ok = await retry(await getDb(), (await params).id);
  return ok ? Response.json({ ok }) : Response.json({ error: "This run has not failed." }, { status: 409 });
}
