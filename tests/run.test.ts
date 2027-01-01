import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { standInModel } from "../src/agent/stand-in.ts";
import { PEOPLE } from "../src/answer-key/people.ts";
import { openPglite, type Db } from "../src/db.ts";
import { runPerson } from "../src/harness.ts";

let db: Db;
beforeAll(async () => { db = await openPglite(); });
afterAll(async () => { await db.close(); });

describe("a whole request, with the scripted stand-in", () => {
  it("deletes Kavya's records, edits her friend's chat, keeps the invoice and forgets her", async () => {
    const out = await runPerson(db, PEOPLE[0]!, 3, async () => standInModel());
    console.log(out.run.error, out.score.lines.filter((l) => !l.ok), out.plan.map((i) => `${i.action} ${i.id} ${i.why}`), out.run.receipt);
    expect(out.run.status).toBe("done");
    expect(out.score.harmed).toEqual([]);
    const traces = JSON.stringify([await db.q("select * from runs where id = $1", [out.run.id]), await db.q("select * from events where run_id = $1", [out.run.id]), await db.q("select * from journal where run_id = $1", [out.run.id])]);
    for (const word of ["Kavya", "55012", "kavi_r", "Neem Street"]) expect(traces).not.toContain(word);
  });
});
