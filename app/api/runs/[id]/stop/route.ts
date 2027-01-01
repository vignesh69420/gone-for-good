import { getDb } from "@/src/db";
import { pullThePlug } from "@/src/demo";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ok = await pullThePlug(await getDb(), (await params).id);
  return ok ? Response.json({ ok }) : Response.json({ error: "No worker is running right now." }, { status: 409 });
}
