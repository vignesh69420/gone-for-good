import { after } from "next/server";
import { getDb } from "@/src/db";
import { workOn } from "@/src/demo";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Called every minute by the schedule in vercel.json, so a run finishes even when its page was closed. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("No", { status: 401 });
  const db = await getDb();
  const stuck = await db.q<{ id: string }>("select id from runs where status in ('finding', 'erasing') and coalesce(lease_until, updated_at) < now() - interval '10 seconds' and created_at > now() - interval '1 day' order by created_at limit 1");
  for (const run of stuck) after(() => workOn(db, run.id));
  return Response.json({ resumed: stuck.length });
}
