// One deletion request, from the customer's letter to the receipt. Every stage is saved, so a
// worker that dies at any point can be replaced by another that carries on from there.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { JsonValue, ModelProvider } from "@future-agi/omega-core";
import type { Db } from "../db.ts";
import { photograph, sweep, type Sweep } from "../check/sweep.ts";
import { changes, filedUnderKnownName, firmTies, planFor, planKey, shared, wordsToTake, type PlanItem } from "../policy.ts";
import { allRecords, applyOnce } from "../shop/store.ts";
import { SYSTEM_INFO, SYSTEMS, type ShopRecord, type SystemId } from "../shop/systems.ts";
import { findIn, review, type Finding, type Reader, type Report } from "./find.ts";
import { fromRecord, fromRequest, holds, identifierKey, isStrong, merge, type Identifier, type Request } from "./identifiers.ts";
import { runSteps } from "./journal.ts";
import { sendStory } from "./story.ts";
import { futureAgi, maskFor, type Mask, type Tracing } from "./trace.ts";

export type Status = "finding" | "waiting" | "erasing" | "done" | "failed";

export type State = {
  round: number;
  /** Goes up when a failed run is tried again, so its journal starts clean. */
  attempt: number;
  /** How often the final check sent the run back to look again. */
  again: number;
  known: Identifier[];
  findings: Finding[];
  plan: PlanItem[];
  before: Record<string, string>;
  approvedAt?: string;
};

export type RunRow = {
  id: string;
  shop_id: string;
  status: Status;
  request: Request;
  state: State;
  receipt: Receipt | null;
  error: string | null;
  kills: number;
  resumes: number;
};

export type Receipt = {
  run: string;
  finishedAt: string;
  erased: number;
  edited: number;
  keptForTax: number;
  leftAlone: number;
  leftByPerson: number;
  sweep: Omit<Sweep, "left"> & { left: number };
  timesStopped: number;
  /** One-way fingerprints of what was searched for. They prove a match and reveal nothing. */
  salt: string;
  fingerprints: string[];
  forgot: boolean;
};

const MAX_ROUNDS = 5;
const MAX_AGAIN = 2;
const LEASE_SECONDS = 4;
const BEAT_MS = 700;

export type WorkerOptions = {
  model: () => Promise<ModelProvider>;
  /** What "pull the plug" does. In the app it ends the process on the spot, with no clean-up. */
  die: () => void;
  /** How long each sample system takes to answer a deletion, as a real one would. */
  paceMs?: number;
  /** For tests: where traces go instead of the network. */
  traceTo?: { env: Record<string, string | undefined>; send: typeof fetch };
};

type Watched = { mask: Mask; tracing: Tracing } | undefined;

async function watch(db: Db, runId: string, options: WorkerOptions): Promise<Watched> {
  const env = options.traceTo?.env ?? process.env;
  if (!env.FI_API_KEY || !env.FI_SECRET_KEY) return undefined;
  const run = await getRun(db, runId);
  if (!run || run.status !== "finding") return undefined;
  const mask = await maskFor(db, run.shop_id, run.state.known);
  const tracing = futureAgi(mask, runId, env, options.traceTo?.send);
  return tracing && { mask, tracing };
}

export async function startRun(db: Db, shopId: string, request: Request): Promise<string> {
  const id = `run_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const state: State = { round: 1, attempt: 1, again: 0, known: fromRequest(request), findings: [], plan: [], before: {} };
  await db.q("insert into runs (id, shop_id, status, request, state) values ($1, $2, 'finding', $3, $4)", [id, shopId, JSON.stringify(request), JSON.stringify(state)]);
  return id;
}

export async function getRun(db: Db, id: string): Promise<RunRow | undefined> {
  return (await db.q<RunRow>("select id, shop_id, status, request, state, receipt, error, kills, resumes from runs where id = $1", [id]))[0];
}

/** `data` holds anything personal, apart from the text, so it can be thrown away at the end. */
export async function say(db: Db, runId: string, kind: string, text: string, more: { system?: SystemId; data?: Record<string, JsonValue> } = {}) {
  await db.q("insert into events (run_id, kind, system, text, data) values ($1, $2, $3, $4, $5)", [runId, kind, more.system ?? null, text, JSON.stringify(more.data ?? {})]);
}

class LostLease extends Error {}

/**
 * Takes the run if nobody is working on it, and works until it needs a person or is finished.
 * Returns false when another worker has it or there is nothing to do.
 */
export async function work(db: Db, runId: string, options: WorkerOptions): Promise<boolean> {
  const owner = randomUUID();
  const claimed = await db.q<{ kills: number; resumes: number }>(
    `update runs set lease_owner = $2, lease_until = now() + interval '${LEASE_SECONDS} seconds', heartbeat_at = now(), kill_asked = false
     where id = $1 and status in ('finding', 'erasing') and (lease_until is null or lease_until < now())
     returning kills, resumes`,
    [runId, owner],
  );
  const mine = claimed[0];
  if (!mine) return false;
  if (mine.kills > mine.resumes) {
    await db.q("update runs set resumes = kills where id = $1", [runId]);
    await say(db, runId, "resumed", "A new worker picked up where the last one stopped.");
  }

  const stop = new AbortController();
  let beating = false;
  const beat = setInterval(async () => {
    if (beating) return;
    beating = true;
    try {
      const rows = await db.q<{ kill_asked: boolean }>(
        `update runs set heartbeat_at = now(), lease_until = now() + interval '${LEASE_SECONDS} seconds' where id = $1 and lease_owner = $2 returning kill_asked`,
        [runId, owner],
      );
      if (!rows[0]) stop.abort(new LostLease("Another worker took over."));
      else if (rows[0].kill_asked) options.die();
    } catch {
      // A missed beat is not fatal. If they keep failing the lease runs out and another worker takes over.
    } finally {
      beating = false;
    }
  }, BEAT_MS);

  let watched: Watched;
  try {
    watched = await watch(db, runId, options);
    await drive(db, runId, owner, stop.signal, options, watched);
  } catch (error) {
    if (!(stop.signal.aborted && stop.signal.reason instanceof LostLease)) {
      const text = error instanceof Error ? error.message : String(error);
      await db.q("update runs set status = 'failed', error = $3, updated_at = now() where id = $1 and lease_owner = $2", [runId, owner, text]);
      await say(db, runId, "failed", "The run stopped on an error. Nothing was lost; it can be tried again.");
    }
  } finally {
    const sent = await watched?.tracing.finish();
    if (sent && sent.batches > 0) await say(db, runId, "traced", sent.accepted === sent.batches ? "Future AGI has the trace of this part, with names and contacts masked" : "Future AGI did not take all of the trace", { data: { ...sent } });
    const told = await sendStory(db, runId, options.traceTo?.env, options.traceTo?.send).catch(() => undefined);
    if (told !== undefined) await say(db, runId, "traced", told >= 200 && told < 300 ? "Future AGI has the whole run as one trace" : "Future AGI did not take the end of the trace", { data: { status: told } });
    clearInterval(beat);
    await db.q("update runs set lease_owner = null, lease_until = null where id = $1 and lease_owner = $2", [runId, owner]);
  }
  return true;
}

async function save(db: Db, runId: string, owner: string, state: State, status?: Status) {
  const rows = await db.q("update runs set state = $3, status = coalesce($4, status), updated_at = now() where id = $1 and lease_owner = $2 returning id", [
    runId, owner, JSON.stringify(state), status ?? null,
  ]);
  if (rows.length === 0) throw new LostLease("Another worker took over.");
}

async function drive(db: Db, runId: string, owner: string, signal: AbortSignal, options: WorkerOptions, watched: Watched): Promise<void> {
  for (;;) {
    const run = await getRun(db, runId);
    if (!run) return;
    if (run.status === "finding") {
      if (await findRound(db, run, owner, signal, options, watched)) return;
    } else if (run.status === "erasing") {
      if (await eraseAndCheck(db, run, owner, options)) return;
    } else return;
  }
}

/** False for a record known to be somebody else's, undefined when nobody has said. */
const notTheirs = (verdict: Finding["verdict"] | undefined): false | undefined => (verdict === "not_them" || verdict === "mentions" ? false : undefined);

/** Whether a second reader should look: the tie is weak, shared, or filed under another name. */
export function isDoubtful(finding: Finding, record: ShopRecord, known: Identifier[], notProof: Set<string>): boolean {
  const ties = known.filter((i) => holds(record, i));
  // Two firm ties of different kinds, such as the order number and the phone, settle it even under a shortened name.
  const firm = new Set(ties.filter((i) => isStrong(i) && !notProof.has(identifierKey(i))).map((i) => i.kind)).size;
  if (finding.verdict === "unsure") return true;
  if (finding.verdict === "about") return firm === 0 || (firm === 1 && !filedUnderKnownName(record, known));
  if (finding.verdict === "not_them") return ties.length > 0;
  return ties.length === 0;
}

/** One round: read what code found in each system, settle the doubtful ones, learn new identifiers. True when a person is needed. */
async function findRound(db: Db, run: RunRow, owner: string, signal: AbortSignal, options: WorkerOptions, watched: Watched): Promise<boolean> {
  const { state } = run;
  const records = await allRecords(db, run.shop_id);
  const byKey = new Map(records.map((r) => [planKey(r), r]));
  const judged = new Set(state.findings.map(planKey));
  const fresh = records.filter((r) => !judged.has(planKey(r)) && state.known.some((i) => holds(r, i)));
  const systems = SYSTEMS.filter((s) => state.round === 1 || fresh.some((r) => r.system === s));

  if (systems.length === 0 || state.round > MAX_ROUNDS) {
    const leftover: Finding[] = systems.length === 0 ? [] : fresh.map((r) => ({ system: r.system, id: r.id, verdict: "unsure", why: "The readers ran out of rounds before this one. Is it theirs?", quotes: [], remove: [] }));
    await makePlan(db, run, owner, { ...state, findings: [...state.findings, ...leftover] }, byKey);
    return true;
  }

  watched?.mask.learn(state.known);
  const reader: Reader = {
    session: run.id,
    ...(watched ? { trace: watched.tracing.sink, onIdentifiers: (found: Identifier[]) => watched.mask.learn(found) } : {}),
    db,
    shopId: run.shop_id,
    model: await options.model(),
    signal,
    onSearch: (where, texts) => {
      const system = where.length === 1 ? where[0] : undefined;
      void say(db, run.id, "search", `Searched ${system ? SYSTEM_INFO[system].name : "every system"}`, { ...(system ? { system } : {}), data: { query: texts } }).catch(() => {});
    },
  };
  const name = (what: string) => `a${state.attempt}-${state.again}-${what}-r${state.round}`;

  const reports = await Promise.all(
    systems.map(async (system) => {
      const candidates = fresh.filter((r) => r.system === system);
      const { results, replayed } = await runSteps(db, run.id, `${name("find")}-${system}`, [
        {
          id: system,
          input: { known: state.known.map(identifierKey), candidates: candidates.map((r) => r.id) },
          run: async () => {
            await say(db, run.id, "reading", `Reading ${SYSTEM_INFO[system].name}`, { system, data: { round: state.round, candidates: candidates.length } });
            return (await findIn(reader, system, { letter: run.request.letter, known: state.known, candidates, round: state.round })) as unknown as JsonValue;
          },
        },
      ]);
      const report = results[0] as unknown as Report;
      const own = report.findings.filter((f) => f.verdict === "about" || f.verdict === "mentions").length;
      await say(db, run.id, "read", replayed ? `${SYSTEM_INFO[system].name} was already read before the stop` : `Read ${SYSTEM_INFO[system].name}`, {
        system,
        data: { found: own, replayed: replayed > 0, cost: report.cost, verdicts: Object.fromEntries(report.findings.map((f) => [f.id, f.verdict])) },
      });
      return report;
    }),
  );

  const found = reports.flatMap((r) => r.findings).filter((f) => !judged.has(planKey(f)));
  const offered = reports.flatMap((r) => r.identifiers);
  const recordOf = (f: Finding) => byKey.get(planKey(f)) as ShopRecord;

  const verdicts = new Map([...state.findings, ...found].map((f) => [planKey(f), f.verdict]));
  const notProof = new Set([...shared(state.known, records, (key) => notTheirs(verdicts.get(key)))].map(identifierKey));
  const firmNow = merge(state.known, found.filter((f) => f.verdict === "about" && !isDoubtful(f, recordOf(f), state.known, notProof)).flatMap((f) => fromRecord(recordOf(f))));
  const doubtful = found.filter((f) => isDoubtful(f, recordOf(f), firmNow, notProof));
  const sure = found.filter((f) => !doubtful.includes(f));

  let settled = sure;
  if (doubtful.length > 0) {
    await say(db, run.id, "reviewing", `A second reader is checking ${doubtful.length} doubtful ${doubtful.length === 1 ? "record" : "records"}`, { data: { records: doubtful.map(planKey) } });
    const { results } = await runSteps(db, run.id, name("review"), [
      {
        id: "review",
        input: { records: doubtful.map(planKey) },
        run: async () =>
          (await review(reader, {
            letter: run.request.letter,
            known: firmNow,
            settled: [...state.findings, ...sure].filter((f) => f.verdict === "about" && byKey.has(planKey(f))).map(recordOf).slice(0, 12),
            doubtful: doubtful.map((f) => ({ record: recordOf(f), first: f })),
          })) as unknown as JsonValue,
      },
    ]);
    const second = results[0] as unknown as Report;
    await say(db, run.id, "reviewed", `The second reader settled ${second.findings.filter((f) => f.verdict !== "unsure").length} of ${doubtful.length}`, { data: { cost: second.cost } });
    const wanted = new Set(doubtful.map(planKey));
    // The second reader may come across further records of theirs while checking. Those count too.
    settled = [...sure, ...second.findings.filter((f) => wanted.has(planKey(f)) || (!judged.has(planKey(f)) && !sure.some((s) => planKey(s) === planKey(f))))];
    offered.push(...second.identifiers);
  }

  const own = new Set(settled.filter((f) => f.verdict === "about").map(planKey));
  const known = merge(
    merge(state.known, settled.filter((f) => f.verdict === "about").flatMap((f) => fromRecord(recordOf(f)))),
    offered.filter((i) => own.has(i.from)),
  );
  const learned = known.slice(state.known.length);
  if (learned.length > 0) await say(db, run.id, "learned", `Learned ${learned.length} more ${learned.length === 1 ? "way" : "ways"} this person appears`, { data: { identifiers: learned.map((i) => ({ kind: i.kind, value: i.value })) } });
  await save(db, run.id, owner, { ...state, round: state.round + 1, known, findings: [...state.findings, ...settled] });
  return false;
}

async function makePlan(db: Db, run: RunRow, owner: string, state: State, byKey: Map<string, ShopRecord>) {
  const order: Record<PlanItem["action"], number> = { ask: 0, erase: 1, redact: 2, keep: 3, leave: 4 };
  const done = new Set(state.plan.map(planKey));
  const verdicts = new Map(state.findings.map((f) => [planKey(f), f.verdict]));
  const notProof = shared(state.known, byKey.values(), (key) => notTheirs(verdicts.get(key)));
  const extra = state.findings
    .filter((f) => byKey.has(planKey(f)) && !done.has(planKey(f)))
    // A stranger's record that a reader only came across while searching is not worth a line in the plan.
    .filter((f) => f.verdict !== "not_them" || state.known.some((i) => holds(byKey.get(planKey(f)) as ShopRecord, i)))
    .map((f) => {
      const record = byKey.get(planKey(f)) as ShopRecord;
      const ties = f.verdict === "not_them" ? firmTies(record, state.known, notProof) : [];
      // A reader may say a record is somebody else's. When the customer's own number stands in it, a person decides.
      if (ties.length > 0) return planFor({ ...f, verdict: "unsure", why: `It carries the customer's ${(ties[0] as Identifier).kind.replace("_", " ")}, and the readers say it isn't theirs: ${f.why} Is it theirs?` }, record, state.again);
      if (f.verdict === "mentions") {
        const remove = wordsToTake(f.remove, state.known, byKey.values(), (key) => verdicts.get(key));
        if (remove.length === 0) return { ...planFor({ ...f, verdict: "not_them" }, record, state.again), rule: "It belongs to somebody else, and so do the contacts on it." };
        return planFor({ ...f, remove }, record, state.again);
      }
      return planFor(f, record, state.again);
    });
  const plan = [...state.plan, ...extra].sort((a, b) => order[a.action] - order[b.action] || SYSTEMS.indexOf(a.system) - SYSTEMS.indexOf(b.system) || a.id.localeCompare(b.id));
  const count = (action: PlanItem["action"]) => extra.filter((i) => i.action === action).length;
  await save(db, run.id, owner, { ...state, plan }, "waiting");
  await say(db, run.id, "plan", "The plan is ready. Nothing is deleted until a person approves it.", {
    data: { erase: count("erase"), redact: count("redact"), keep: count("keep"), ask: count("ask"), leave: count("leave") },
  });
}

export type Approval = {
  /** For records the readers couldn't settle, by plan key. Anything unanswered is left alone. */
  answers?: Record<string, "erase" | "leave">;
  /** Records the person takes off the plan. */
  spare?: string[];
};

/** A person's yes. It fixes exactly what will change and photographs everything else. */
export async function approve(db: Db, runId: string, approval: Approval = {}): Promise<boolean> {
  return db.tx(async (tx) => {
    const run = (await tx.q<RunRow>("select id, shop_id, status, request, state from runs where id = $1 for update", [runId]))[0];
    if (!run || run.status !== "waiting") return false;
    const spare = new Set(approval.spare ?? []);
    const plan = run.state.plan.map((item): PlanItem => {
      const key = planKey(item);
      if (item.action === "ask") {
        return approval.answers?.[key] === "erase"
          ? { ...item, action: "erase", rule: "A person at the shop said it is theirs.", byPerson: true }
          : { ...item, action: "leave", rule: "A person at the shop decided to leave it.", byPerson: true };
      }
      return spare.has(key) ? { ...item, action: "leave", words: [], rule: "A person at the shop decided to leave it.", byPerson: true } : item;
    });
    const now = photograph(await allRecords(tx, run.shop_id));
    let before = now;
    if (run.state.again > 0) {
      // Keep the first photograph. Only the records this run has itself edited since get a new one.
      const edited = await tx.q<{ key: string }>("select system || '/' || record_id as key from ops where run_id = $1 and action = 'redact'", [runId]);
      before = { ...now, ...run.state.before };
      for (const { key } of edited) if (now[key]) before[key] = now[key];
    }
    const state: State = { ...run.state, plan, before, approvedAt: new Date().toISOString() };
    await tx.q("update runs set state = $2, status = 'erasing', updated_at = now() where id = $1", [runId, JSON.stringify(state)]);
    await say(tx, runId, "approved", "A person approved the plan.");
    return true;
  });
}

async function eraseAndCheck(db: Db, run: RunRow, owner: string, options: WorkerOptions): Promise<boolean> {
  const { state } = run;
  const todo = state.plan.filter((i) => changes(i) && i.look === state.again);
  await runSteps(
    db,
    run.id,
    `a${state.attempt}-${state.again}-erase`,
    todo.map((item) => ({
      id: planKey(item),
      input: { action: item.action, words: item.words.length },
      run: async () => {
        await new Promise((r) => setTimeout(r, options.paceMs ?? 1500));
        const result = await applyOnce(db, {
          // The same for every attempt, so no retry can ever do it twice.
          key: `${run.id}:${item.look}:${planKey(item)}`,
          runId: run.id,
          shopId: run.shop_id,
          system: item.system,
          recordId: item.id,
          action: item.action === "erase" ? "erase" : "redact",
          words: item.words,
        });
        const verb = item.action === "erase" ? "Deleted" : item.action === "keep" ? "Trimmed" : "Edited";
        await say(db, run.id, "change", `${verb} ${item.id} in ${SYSTEM_INFO[item.system].name}`, { system: item.system, data: { id: item.id, action: item.action, again: result === "already done" } });
        return result;
      },
    })),
  );

  const now = await allRecords(db, run.shop_id);
  const result = sweep({ now, known: state.known, plan: state.plan, before: state.before });
  if (!result.clean && state.again < MAX_AGAIN) {
    const back = new Set(result.left.map(planKey));
    await say(db, run.id, "again", `The final check found ${result.left.length} more. Looking again.`, { data: { left: result.left.map(planKey) } });
    // Forget the verdicts on what is still there, so the readers judge those records afresh.
    await save(db, run.id, owner, { ...state, again: state.again + 1, round: 2, findings: state.findings.filter((f) => !back.has(planKey(f))), plan: state.plan.filter((i) => !back.has(planKey(i))) }, "finding");
    return false;
  }
  await finish(db, run, owner, result);
  return true;
}

async function finish(db: Db, run: RunRow, owner: string, result: Sweep) {
  const { state } = run;
  const salt = randomBytes(16).toString("hex");
  const latest = await getRun(db, run.id);
  const receipt: Receipt = {
    run: run.id,
    finishedAt: new Date().toISOString(),
    erased: state.plan.filter((i) => i.action === "erase").length,
    edited: state.plan.filter((i) => i.action === "redact").length,
    keptForTax: state.plan.filter((i) => i.action === "keep").length,
    leftAlone: state.plan.filter((i) => i.action === "leave" && !i.byPerson).length,
    leftByPerson: state.plan.filter((i) => i.action === "leave" && i.byPerson).length,
    sweep: { ...result, left: result.left.length },
    timesStopped: latest?.kills ?? 0,
    salt,
    fingerprints: state.known.map((i) => createHash("sha256").update(`${salt}:${identifierKey(i)}`).digest("hex").slice(0, 24)),
    forgot: true,
  };
  // The agent's own notes are personal data too. They go last, in the same transaction as the receipt.
  await db.tx(async (tx) => {
    await tx.q("delete from journal where run_id = $1", [run.id]);
    await tx.q("update events set data = data - 'query' - 'identifiers' where run_id = $1", [run.id]);
    const empty: State = { ...state, known: [], findings: [], plan: state.plan.map((i) => ({ ...i, title: "", why: "", quotes: [], words: [] })), before: {} };
    const rows = await tx.q("update runs set status = 'done', receipt = $3, state = $4, request = $5, updated_at = now() where id = $1 and lease_owner = $2 returning id", [
      run.id, owner, JSON.stringify(receipt), JSON.stringify(empty), JSON.stringify({ name: "", letter: "" }),
    ]);
    if (rows.length === 0) throw new LostLease("Another worker took over.");
    await say(tx, run.id, "done", result.clean ? "Nothing is left that nobody can explain. The agent deleted its own notes too." : "The final check still finds something. A person should look.");
  });
}

/** Tries a failed run again from its last saved stage. */
export async function retry(db: Db, runId: string): Promise<boolean> {
  const rows = await db.q(
    `update runs set status = case when state ? 'approvedAt' and jsonb_array_length(state->'plan') > 0 then 'erasing' else 'finding' end,
       state = jsonb_set(state, '{attempt}', to_jsonb((state->>'attempt')::int + 1)), error = null, updated_at = now()
     where id = $1 and status = 'failed' returning id`,
    [runId],
  );
  return rows.length > 0;
}
