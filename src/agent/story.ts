// Joins a whole run into one trace on Future AGI. Omega traces each reader by itself; this adds what
// happens around them: the person's yes, the deletions, a stop and a restart, the final check and the marks.
// These spans hold counts and times only, so there is nothing personal in them to mask.
import { createHash } from "node:crypto";
import { resolveFutureAgiTracingConfig } from "@future-agi/omega-core";
import type { Db } from "../db.ts";

const hex = (text: string, length: number) => createHash("sha256").update(text).digest("hex").slice(0, length);
/** The same for every worker that touches the run, so a restart goes on in the same trace. */
export const traceOf = (runId: string) => hex(`trace:${runId}`, 32);
const rootOf = (runId: string) => hex(`root:${runId}`, 16);

type Span = { traceId: string; spanId: string; parentSpanId?: string } & Record<string, unknown>;
type Body = { resourceSpans: { scopeSpans: { spans: Span[] }[] }[] };

/** Moves one reader's spans into the run's trace, under its root. */
export function joinRun(body: string, runId: string): string {
  const parsed = JSON.parse(body) as Body;
  for (const r of parsed.resourceSpans) for (const s of r.scopeSpans) for (const span of s.spans) {
    span.traceId = traceOf(runId);
    span.parentSpanId ||= rootOf(runId);
  }
  return JSON.stringify(parsed);
}

type Kind = "AGENT" | "CHAIN" | "GUARDRAIL" | "EVALUATOR";
type Step = { key: string; name: string; kind: Kind; from: Date; to: Date; input?: string; output: Record<string, unknown> | string; numbers?: Record<string, number>; events?: { name: string; at: Date }[]; root?: boolean };

const nano = (d: Date) => `${BigInt(d.getTime()) * 1_000_000n}`;
const text = (key: string, value: string) => ({ key, value: { stringValue: value } });

function spanFor(runId: string, step: Step): Span {
  const output = typeof step.output === "string" ? step.output : JSON.stringify(step.output);
  return {
    traceId: traceOf(runId),
    spanId: step.root ? rootOf(runId) : hex(`${step.key}:${runId}`, 16),
    ...(step.root ? {} : { parentSpanId: rootOf(runId) }),
    name: step.name,
    kind: 1,
    startTimeUnixNano: nano(step.from),
    endTimeUnixNano: nano(step.to),
    attributes: [
      text("session.id", runId),
      text("fi.span.kind", step.kind),
      ...(step.input ? [text("input.value", step.input), text("input.mime_type", "text/plain")] : []),
      text("output.value", output),
      text("output.mime_type", typeof step.output === "string" ? "text/plain" : "application/json"),
      ...Object.entries(step.numbers ?? {}).map(([key, value]) => ({ key, value: { doubleValue: value } })),
    ],
    events: (step.events ?? []).map((e) => ({ name: e.name, timeUnixNano: nano(e.at), attributes: [] })),
    status: { code: 1 },
  };
}

type Env = Record<string, string | undefined>;

/** Sends the steps and returns the service's answer, or undefined when the keys are not set. */
async function post(runId: string, steps: Step[], env: Env, send: typeof fetch): Promise<number | undefined> {
  const config = resolveFutureAgiTracingConfig({ ...env, OMEGA_FI_TRACING: "on" });
  if (!config || steps.length === 0) return undefined;
  const project = env.FI_PROJECT_NAME || "gone-for-good";
  const body = {
    resourceSpans: [{
      resource: { attributes: [text("service.name", "gone-for-good"), text("project_name", project), text("project_type", "observe"), text("session_name", runId)] },
      scopeSpans: [{ scope: { name: "gone-for-good" }, spans: steps.map((s) => spanFor(runId, s)) }],
    }],
  };
  try {
    const response = await send(config.url, { method: "POST", headers: { "content-type": "application/json", "X-Api-Key": config.apiKey, "X-Secret-Key": config.secretKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    return response.status;
  } catch {
    return 0;
  }
}

/** Once a run is finished: its root and everything code and people did in it. */
export async function sendStory(db: Db, runId: string, env: Env = process.env, send: typeof fetch = fetch): Promise<number | undefined> {
  type Row = { status: string; created_at: string; updated_at: string; kills: number; receipt: { erased: number; edited: number; keptForTax: number; sweep: { clean: boolean; left: number; looked: { records: number; identifiers: number }; others: { unchanged: number; total: number } } } | null };
  const run = (await db.q<Row>("select status, created_at, updated_at, kills, receipt from runs where id = $1", [runId]))[0];
  if (!run?.receipt) return undefined;
  const events = (await db.q<{ kind: string; at: string }>("select kind, at from events where run_id = $1 order by id", [runId])).map((e) => ({ kind: e.kind, at: new Date(e.at) }));
  const of = (kind: string) => events.filter((e) => e.kind === kind);
  const [from, to] = [new Date(run.created_at), new Date(run.updated_at)];
  const { erased, edited, keptForTax, sweep } = run.receipt;
  const changes = of("change");
  const steps: Step[] = [
    { key: "root", root: true, name: "Forget one customer", kind: "AGENT", from, to, input: "A customer asks the shop to delete everything it holds about them.", output: { deleted: erased, edited, kept_for_tax: keptForTax, stopped: run.kills, left_without_a_reason: sweep.left, others_unchanged: `${sweep.others.unchanged} of ${sweep.others.total}` } },
  ];
  of("approved").forEach((yes, n) => {
    const asked = of("plan")[n]?.at ?? yes.at;
    steps.push({ key: `approve-${n}`, name: "A person approves the plan", kind: "CHAIN", from: asked, to: yes.at, output: "Approved. Nothing was deleted before this." });
  });
  const [first, last] = [changes[0], changes.at(-1)];
  if (first && last) {
    steps.push({
      key: "delete", name: "Delete, one journaled step at a time", kind: "CHAIN", from: first.at, to: last.at, output: { changes: changes.length, stopped: run.kills },
      events: [...of("change").map((e) => ({ name: "one record done", at: e.at })), ...of("stopped").map((e) => ({ name: "the worker was killed", at: e.at })), ...of("resumed").map((e) => ({ name: "a new worker took over", at: e.at }))].sort((a, b) => a.at.getTime() - b.at.getTime()),
    });
  }
  steps.push({
    key: "check", name: "Final check, code only", kind: "GUARDRAIL", from: last?.at ?? to, to, output: { clean: sweep.clean, records_read: sweep.looked.records, left_without_a_reason: sweep.left, others_unchanged: sweep.others.unchanged, others: sweep.others.total },
    numbers: { "check.left_without_a_reason": sweep.left, "check.others_changed": sweep.others.total - sweep.others.unchanged },
  });
  return post(runId, steps, env, send);
}

export type Marks = { right: number; hidden: number; harmed: number; questions: number };

/** For a made-up person with an answer key: the marks, as the last step of the same trace. */
export async function sendMarks(runId: string, trap: string, marks: Marks, env: Env = process.env, send: typeof fetch = fetch): Promise<number | undefined> {
  const now = new Date();
  return post(runId, [{
    key: "marks", name: "Marked against the answer key", kind: "EVALUATOR", from: now, to: now, input: trap, output: marks,
    numbers: { "eval.handled_right": marks.hidden === 0 ? 1 : marks.right / marks.hidden, "eval.strangers_harmed": marks.harmed, "eval.questions_asked": marks.questions },
  }], env, send);
}
