import { after } from "next/server";
import { getDb } from "@/src/db";
import { usesStandIn, workOn } from "@/src/demo";
import { scoreNext } from "@/src/evals";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Called by the schedules in vercel.json: every minute from midnight to 2 AM UTC, when the day's runs
 * start again and scoring has its turn, and every half hour otherwise, so the database can sleep.
 * It finishes runs whose worker died and whose page was closed (an open page does that by itself),
 * and scores the next people of a new round when nothing else needs doing.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return new Response("No", { status: 401 });
  const db = await getDb();
  const stuck = await db.q<{ id: string }>(
    `select id from runs where status in ('finding', 'erasing') and coalesce(lease_until, updated_at) < now() - interval '10 seconds'
       and created_at > now() - interval '1 day' order by created_at limit 1`,
  );
  const run = stuck[0];
  if (run) after(() => workOn(db, run.id));
  else if (!usesStandIn()) {
    const until = Date.now() + 200_000;
    after(async () => {
      while (Date.now() < until && (await scoreNext(db))) {}
    });
  }
  return Response.json({ resumed: stuck.length });
}
