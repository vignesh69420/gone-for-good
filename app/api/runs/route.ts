import { z } from "zod";
import { ownSchema } from "@/src/answer-key/own";
import { begin, Refused } from "@/src/demo";
import { getDb } from "@/src/db";

const body = z.union([z.object({ person: z.string().max(40) }), z.object({ own: ownSchema })]);

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the form." }, { status: 400 });
  try {
    return Response.json(await begin(await getDb(), parsed.data));
  } catch (error) {
    if (error instanceof Refused) return Response.json({ error: error.message }, { status: 409 });
    throw error;
  }
}
