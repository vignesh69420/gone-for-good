// What the web page can do, apart from the web: make a shop, hide someone, start and watch a run.
import { randomInt, randomUUID } from "node:crypto";
import { approve, getRun, say, startRun, work, type Approval, type Receipt, type Status } from "./agent/run.ts";
import { gatewayModel } from "./agent/model.ts";
import { standInModel } from "./agent/stand-in.ts";
import type { Hidden, TestPerson } from "./answer-key/case.ts";
import { HideProblem, hideOwn, type Own } from "./answer-key/own.ts";
import { PEOPLE } from "./answer-key/people.ts";
import { score, type Score } from "./answer-key/score.ts";
import type { Db } from "./db.ts";
import type { PlanItem } from "./policy.ts";
import { background } from "./shop/generate.ts";
import { addRecords, allRecords, readRecord } from "./shop/store.ts";
import { isSystem, type ShopRecord, type SystemId } from "./shop/systems.ts";

export const DAILY_RUNS = Number(process.env.GONE_DAILY_RUNS ?? 40);
/** True when no model is set up: the page then says the reader is a scripted stand-in. */
export const usesStandIn = () => process.env.GONE_STAND_IN === "1" || !(process.env.VERCEL || process.env.AI_GATEWAY_API_KEY);

export class Refused extends Error {}

/** Counts one run against the day's limit, for visitors and for our own scoring alike. False when none is left. */
export async function spendOne(db: Db, limit = DAILY_RUNS): Promise<boolean> {
  const used = await db.q<{ runs: number }>(
    `insert into spend (day, runs) values (current_date, 1)
     on conflict (day) do update set runs = spend.runs + 1 where spend.runs < $1 returning runs`,
    [limit],
  );
  return used.length > 0;
}

export type Choice = { person: string } | { own: Own };

export async function begin(db: Db, choice: Choice): Promise<{ run: string }> {
  await db.q("delete from records where shop_id in (select id from shops where expires_at < now())");
  await db.q("delete from sealed where shop_id in (select id from shops where expires_at < now())");
  const seed = randomInt(1, 1_000_000);
  let person: TestPerson | undefined;
  try {
    person = "own" in choice ? hideOwn(choice.own, seed) : PEOPLE.find((p) => p.id === choice.person);
  } catch (error) {
    if (error instanceof HideProblem) throw new Refused(error.message);
    throw error;
  }
  if (!person) throw new Refused("Nobody by that name is in the list.");
  if (!usesStandIn() && !(await spendOne(db))) throw new Refused("Today’s runs are used up. They start again at midnight UTC.");
  const shop = `shop_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  await db.q("insert into shops (id, seed, expires_at) values ($1, $2, now() + interval '24 hours')", [shop, seed]);
  await addRecords(db, shop, [...background(seed).records, ...person.hidden.map((h) => h.record)]);
  // Kept apart, for the marking at the end. The agent has no way to read it.
  await db.q("insert into sealed (shop_id, originals, hidden) values ($1, $2, $3)", [shop, JSON.stringify(await allRecords(db, shop)), JSON.stringify(person.hidden)]);
  return { run: await startRun(db, shop, person.request) };
}

export type Tile = { system: SystemId; id: string; kind: string; now: "there" | "erased" | "edited" };

export type View = {
  id: string;
  status: Status;
  letter: string;
  name: string;
  standIn: boolean;
  /** False while nobody is working on a run that still has work to do. */
  working: boolean;
  kills: number;
  tiles: Tile[];
  plan: (Omit<PlanItem, "title"> & { title: string })[];
  events: { id: number; at: string; kind: string; system: SystemId | null; text: string; data: Record<string, unknown> }[];
  receipt: Receipt | null;
  error: string | null;
};

export async function view(db: Db, id: string): Promise<View | undefined> {
  const run = await getRun(db, id);
  if (!run) return undefined;
  const [now, ops, events, lease] = await Promise.all([
    db.q<{ system: SystemId; id: string; kind: string }>("select system, id, kind from records where shop_id = $1", [run.shop_id]),
    db.q<{ system: SystemId; record_id: string; action: string }>("select system, record_id, action from ops where run_id = $1", [id]),
    db.q<View["events"][number]>("select id::int as id, at, kind, system, text, data from events where run_id = $1 order by id", [id]),
    db.q<{ working: boolean }>("select coalesce(lease_until > now(), false) as working from runs where id = $1", [id]),
  ]);
  const edited = new Set(ops.filter((o) => o.action === "redact").map((o) => `${o.system}/${o.record_id}`));
  const tiles: Tile[] = [
    ...now.map((r): Tile => ({ ...r, now: edited.has(`${r.system}/${r.id}`) ? "edited" : "there" })),
    ...ops.filter((o) => o.action === "erase").map((o): Tile => ({ system: o.system, id: o.record_id, kind: "", now: "erased" })),
  ].sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  return {
    id,
    status: run.status,
    letter: run.request.letter,
    name: run.request.name,
    standIn: usesStandIn(),
    working: lease[0]?.working ?? false,
    kills: run.kills,
    tiles,
    plan: run.state.plan,
    events,
    receipt: run.receipt,
    error: run.error,
  };
}

export const needsWorker = (v: View) => (v.status === "finding" || v.status === "erasing") && !v.working;

/** Works on a run in this process. "Pull the plug" ends the process itself, in the middle of whatever it does. */
export function workOn(db: Db, id: string): Promise<boolean> {
  return work(db, id, {
    model: usesStandIn() ? async () => standInModel({ delayMs: 700 }) : gatewayModel,
    die: () => process.exit(1),
  });
}

export const approveRun = (db: Db, id: string, approval: Approval) => approve(db, id, approval);

export async function pullThePlug(db: Db, id: string): Promise<boolean> {
  const rows = await db.q("update runs set kill_asked = true, kills = kills + 1 where id = $1 and status in ('finding', 'erasing') and lease_until > now() and not kill_asked returning id", [id]);
  if (rows.length > 0) await say(db, id, "stopped", "You pulled the plug. The worker's process is dead.");
  return rows.length > 0;
}

export async function readOne(db: Db, id: string, system: string, recordId: string): Promise<ShopRecord | undefined> {
  const run = await getRun(db, id);
  return run && isSystem(system) ? readRecord(db, run.shop_id, system, recordId) : undefined;
}

export type Marked = { score: Score; hidden: { system: SystemId; id: string; relation: Hidden["relation"]; before: string; after: string | null }[] };

/** Opens the sealed answer key, once the run is over. */
export async function mark(db: Db, id: string): Promise<Marked | undefined> {
  const run = await getRun(db, id);
  if (!run || run.status !== "done") return undefined;
  const sealed = (await db.q<{ originals: ShopRecord[]; hidden: Hidden[] }>("select originals, hidden from sealed where shop_id = $1", [run.shop_id]))[0];
  if (!sealed) return undefined;
  const after = await allRecords(db, run.shop_id);
  const asked = run.state.plan.filter((i) => i.byPerson).map((i) => `${i.system}/${i.id}`);
  return {
    score: score({ before: sealed.originals, after, hidden: sealed.hidden, plan: run.state.plan, askedKeys: asked }),
    hidden: sealed.hidden.map((h) => ({
      system: h.record.system,
      id: h.record.id,
      relation: h.relation,
      before: h.record.body,
      after: after.find((r) => r.system === h.record.system && r.id === h.record.id)?.body ?? null,
    })),
  };
}
