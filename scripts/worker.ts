// A worker in a process of its own, for `npm run try` and the crash test.
//   node scripts/worker.ts <run id> [--stand-in]
import { setTimeout as wait } from "node:timers/promises";
import { gatewayModel } from "../src/agent/model.ts";
import { getRun, work } from "../src/agent/run.ts";
import { standInModel } from "../src/agent/stand-in.ts";
import { getDb } from "../src/db.ts";

const id = process.argv[2] as string;
const standIn = process.argv.includes("--stand-in");
const db = await getDb();
// A dead worker holds its lease for a few seconds more. Wait it out, as the real page does.
for (let n = 0; n < 40; n++) {
  const worked = await work(db, id, {
    model: standIn ? async () => standInModel({ delayMs: 150 }) : gatewayModel,
    die: () => process.exit(1),
    paceMs: Number(process.env.GONE_PACE_MS ?? 500),
  });
  const run = await getRun(db, id);
  if (worked || !run || !["finding", "erasing"].includes(run.status)) break;
  await wait(300);
}
await db.close();
