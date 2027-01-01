import { getDb } from "@/src/db";
import { readOne } from "@/src/demo";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(request.url);
  const record = await readOne(await getDb(), (await params).id, url.searchParams.get("system") ?? "", url.searchParams.get("record") ?? "");
  return record ? Response.json(record, { headers: { "cache-control": "no-store" } }) : Response.json({ error: "This record is gone." }, { status: 404 });
}
