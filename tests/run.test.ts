import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { standInModel } from "../src/agent/stand-in.ts";
import { PEOPLE } from "../src/answer-key/people.ts";
import { openPglite, type Db } from "../src/db.ts";
import { runPerson } from "../src/harness.ts";
import { background } from "../src/shop/generate.ts";

let db: Db;
beforeAll(async () => { db = await openPglite(); });
afterAll(async () => { await db.close(); });

describe("a whole request, with the scripted stand-in", () => {
  it("deletes Kavya's records, edits her friend's chat, keeps the invoice and forgets her", async () => {
    const out = await runPerson(db, PEOPLE[0]!, 3, async () => standInModel());
    expect(out.status).toBe("done");
    expect(out.score.harmed).toEqual([]);
    const traces = JSON.stringify([await db.q("select * from runs where id = $1", [out.run!.id]), await db.q("select * from events where run_id = $1", [out.run!.id]), await db.q("select * from journal where run_id = $1", [out.run!.id])]);
    for (const word of ["Kavya", "55012", "kavi_r", "Neem Street"]) expect(traces).not.toContain(word);
  });

  it("sends Future AGI the readers' work with everybody's details masked", async () => {
    const sent: string[] = [];
    const send = (async (_: unknown, init?: RequestInit) => { sent.push(String(init?.body)); return new Response("{}"); }) as typeof fetch;
    const kavya = PEOPLE[0]!;
    await runPerson(db, kavya, 3, async () => standInModel(), { traceTo: { env: { FI_API_KEY: "test-key-1", FI_SECRET_KEY: "test-secret-1" }, send } });
    const all = sent.join("\n");
    for (const word of ["gone-for-good", "‹name 1›", "Blue stoneware mug"]) expect(all.includes(word), word).toBe(true);
    expect(all).not.toMatch(/trace_[0-9a-f-]*‹/);
    for (const word of ["Kavya", "Raman", "kavya.raman", "48213", "Neem Street", "Meera"]) expect(all.includes(word), word).toBe(false);
    for (const other of background(3).people) for (const word of [other.name, other.email!, other.phone!, other.address!]) expect(all.includes(word), word).toBe(false);

    // One run is one trace: every reader, and what code and people did around them, under one root.
    type Span = { traceId: string; spanId: string; parentSpanId?: string; name: string };
    const spans = sent.flatMap((body) => (JSON.parse(body) as { resourceSpans: { scopeSpans: { spans: Span[] }[] }[] }).resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans)));
    expect(new Set(spans.map((s) => s.traceId)).size).toBe(1);
    expect(spans.filter((s) => !s.parentSpanId).map((s) => s.name)).toEqual(["Forget one customer"]);
    const ids = new Set(spans.map((s) => s.spanId));
    expect(spans.filter((s) => s.parentSpanId && !ids.has(s.parentSpanId))).toEqual([]);
    for (const name of ["invoke_agent finder-orders", "invoke_agent second-reader", "A person approves the plan", "Delete, one journaled step at a time", "Final check, code only"]) expect(spans.some((s) => s.name === name), name).toBe(true);
  });
});
