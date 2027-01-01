import { z } from "zod";
import { getDb } from "@/src/db";
import { approveRun } from "@/src/demo";

const body = z.object({
  answers: z.record(z.string(), z.enum(["erase", "leave"])).default({}),
  spare: z.array(z.string()).max(200).default([]),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return Response.json({ error: "That answer has the wrong shape." }, { status: 400 });
  const ok = await approveRun(await getDb(), (await params).id, parsed.data);
  return ok ? Response.json({ ok }) : Response.json({ error: "There is no plan waiting for a yes." }, { status: 409 });
}
