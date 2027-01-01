// The whole story in a terminal: a request, a plan, a worker killed halfway, another one finishing.
//   npm run try                 scripted stand-in, no key, no cost
//   npm run try -- --real       the real model (needs AI_GATEWAY_API_KEY)
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { approve, getRun, startRun } from "../src/agent/run.ts";
import { PEOPLE } from "../src/answer-key/people.ts";
import { score } from "../src/answer-key/score.ts";
import { openPglite, openPostgres, type Db } from "../src/db.ts";
import { planKey } from "../src/policy.ts";
import { background } from "../src/shop/generate.ts";
import { addRecords, allRecords } from "../src/shop/store.ts";

const real = process.argv.includes("--real");
const person = PEOPLE.find((p) => p.id === (process.argv[process.argv.indexOf("--person") + 1] ?? "")) ?? PEOPLE[0]!;
const dir = process.env.GONE_DATA_DIR ?? mkdtempSync(join(tmpdir(), "gone-"));
const url = process.env.DATABASE_URL;
// PGlite lives in one process at a time, so the shop is opened, used and closed again between workers.
const withDb = async <T>(fn: (db: Db) => Promise<T>): Promise<T> => {
  const db = url ? await openPostgres(url) : await openPglite(dir);
  try { return await fn(db); } finally { await db.close(); }
};

const shop = `try-${Date.now()}`;
const before = await withDb(async (db) => {
  await addRecords(db, shop, [...background(11).records, ...person.hidden.map((h) => h.record)]);
  return allRecords(db, shop);
});
console.log(`A shop with ${before.length} records. ${person.hidden.filter((h) => h.relation !== "other").length} of them hold something about ${person.request.name}.\n"${person.request.letter}"\n`);
const id = await withDb((db) => startRun(db, shop, person.request));

const worker = (killAfterMs?: number) =>
  new Promise<string>((done) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, "worker.ts"), id, ...(real ? [] : ["--stand-in"])], { stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, GONE_DATA_DIR: dir } });
    const timer = killAfterMs ? setTimeout(() => child.kill("SIGKILL"), killAfterMs) : undefined;
    child.on("exit", (code, signal) => { clearTimeout(timer); done(signal ? `killed (${signal})` : `exit ${code}`); });
  });

console.log(`Worker 1 is reading the shop … ${await worker()}`);
const plan = await withDb(async (db) => (await getRun(db, id))?.state.plan ?? []);
for (const i of plan) console.log(`  ${i.action.padEnd(6)} ${i.system.padEnd(10)} ${i.id.padEnd(10)} ${i.why}`);
await withDb((db) => approve(db, id));
console.log("\nApproved. Worker 2 starts deleting and is killed halfway …");
console.log(`Worker 2: ${await worker(3_500)}`);
const midway = await withDb(async (db) => ({ run: await getRun(db, id), ops: await db.q("select 1 from ops where run_id = $1", [id]) }));
console.log(`  The run says "${midway.run?.status}", with ${midway.ops.length} changes made so far.`);
await withDb((db) => db.q("update runs set kills = kills + 1 where id = $1", [id]));
await wait(500);
console.log(`Worker 3 takes over … ${await worker()}`);

await withDb(async (db) => {
  const run = await getRun(db, id);
  const after = await allRecords(db, shop);
  const s = score({ before, after, hidden: person.hidden, plan, askedKeys: plan.filter((i) => i.action === "ask").map(planKey) });
  for (const e of await db.q<{ text: string; data: { again?: boolean } }>("select text, data from events where run_id = $1 and kind in ('resumed', 'change', 'done', 'failed', 'again') order by id", [id])) console.log(`  ${e.text}${e.data.again ? " (it was already done before the stop)" : ""}`);
  const r = run?.receipt;
  if (r) console.log(`\nFinal check, by code: ${r.sweep.looked.records} records against ${r.sweep.looked.identifiers} identifiers. Left without a reason: ${r.sweep.left}. Somebody else's records unchanged: ${r.sweep.others.unchanged} of ${r.sweep.others.total}.`);
  console.log(`Answer key: ${s.right} of ${s.hidden} handled as they should be, ${s.harmed.length} harmed.`);
  for (const l of s.lines) if (!l.ok) console.log(`  - ${l.key}: wanted ${l.want}, got ${l.got}`);
});
