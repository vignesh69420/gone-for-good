// Puts one test person in a fresh shop and runs a whole request, approving as the shop's person would.
import { randomUUID } from "node:crypto";
import type { ModelProvider } from "@future-agi/omega-core";
import { approve, getRun, startRun, work, type RunRow, type WorkerOptions } from "./agent/run.ts";
import type { TestPerson } from "./answer-key/case.ts";
import { score, type Score } from "./answer-key/score.ts";
import { runScript } from "./baseline/script.ts";
import type { Db } from "./db.ts";
import { planKey, type PlanItem } from "./policy.ts";
import { background } from "./shop/generate.ts";
import { addRecords, allRecords } from "./shop/store.ts";

export type Outcome = { person: string; status: string; error: string | null; run?: RunRow; plan: PlanItem[]; score: Score; seconds: number };

export async function runPerson(db: Db, person: TestPerson, seed: number, model: () => Promise<ModelProvider>, more: Partial<WorkerOptions> = {}): Promise<Outcome> {
  const shop = `shop_${randomUUID().slice(0, 8)}`;
  await addRecords(db, shop, [...background(seed).records, ...person.hidden.map((h) => h.record)]);
  const before = await allRecords(db, shop);
  const started = Date.now();
  const id = await startRun(db, shop, person.request);
  const options: WorkerOptions = { model, die: () => {}, paceMs: 0, ...more };
  let plan: PlanItem[] = [];
  const asked = new Set<string>();
  for (let stage = 0; stage < 6; stage++) {
    await work(db, id, options);
    const run = await getRun(db, id);
    if (run?.status !== "waiting") break;
    plan = run.state.plan;
    // The person at the shop knows their own customers, so questions get the true answer.
    const answers: Record<string, "erase" | "leave"> = {};
    for (const item of plan) {
      if (item.action !== "ask") continue;
      asked.add(planKey(item));
      const truth = person.hidden.find((h) => planKey(h.record) === planKey(item))?.relation;
      answers[planKey(item)] = truth === "about" ? "erase" : "leave";
    }
    await approve(db, id, { answers });
  }
  const run = (await getRun(db, id)) as RunRow;
  const after = await allRecords(db, shop);
  return { person: person.id, status: run.status, error: run.error, run, plan, score: score({ before, after, hidden: person.hidden, plan, askedKeys: [...asked] }), seconds: (Date.now() - started) / 1000 };
}

/** The same shop and the same marking, for the plain script. */
export async function runPersonWithScript(db: Db, person: TestPerson, seed: number): Promise<Outcome> {
  const shop = `shop_${randomUUID().slice(0, 8)}`;
  await addRecords(db, shop, [...background(seed).records, ...person.hidden.map((h) => h.record)]);
  const before = await allRecords(db, shop);
  const started = Date.now();
  await runScript(db, shop, person.request);
  return { person: person.id, status: "done", error: null, plan: [], score: score({ before, after: await allRecords(db, shop), hidden: person.hidden, plan: [], askedKeys: [] }), seconds: (Date.now() - started) / 1000 };
}
