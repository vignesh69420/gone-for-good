import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fromRequest, holds, filedUnder } from "../src/agent/identifiers.ts";
import { onlyLost } from "../src/answer-key/score.ts";
import { PEOPLE as SEEN } from "../src/answer-key/people.ts";
import { UNSEEN } from "../src/answer-key/unseen.ts";
import { photograph, sweep } from "../src/check/sweep.ts";
import { openPglite } from "../src/db.ts";
import type { PlanItem } from "../src/policy.ts";
import { background } from "../src/shop/generate.ts";
import { addRecords, allRecords, applyOnce, matches, redactText } from "../src/shop/store.ts";
import { digits, hasPhone, hasWords } from "../src/shop/text.ts";

const PEOPLE = [...SEEN, ...UNSEEN];

describe("matching text", () => {
  it("finds a phone number in any format and not a near miss", () => {
    for (const t of ["+91-55340-71126", "055340 71126", "call 553 407 1126 now", "sent to=+915534071126 x", "५५३४० ७११२६"]) expect(hasPhone(t, "55340 71126"), t).toBe(true);
    expect(hasPhone("sent to=+915534071162", "55340 71126")).toBe(false);
  });
  it("reads digits of other scripts", () => expect(digits("௫௫-12")).toBe("5512"));
  it("matches names as whole words, whatever the case or accent", () => {
    expect(hasWords("Mr KÁVYA   raman!", "Kavya Raman")).toBe(true);
    expect(hasWords("Kavyanjali", "Kavya")).toBe(false);
    expect(hasWords("நான் செல்வி முருகன்.", "செல்வி முருகன்")).toBe(true);
  });
  it("searches parts of words and numbers with gaps", () => {
    expect(matches("Siddhu, Indore", "sidd")).toBe(true);
    expect(matches("call 553 407 1126", "4071126")).toBe(true);
  });
  it("reads the identifiers in a letter", () => {
    const found = fromRequest({ name: "Ritika Sen", letter: "Email ritika.sen@post.example. Call +91 55288 13649 about TL-20271" });
    expect(found.map((i) => `${i.kind}=${i.value}`)).toEqual(["name=Ritika Sen", "email=ritika.sen@post.example", "phone=+91 55288 13649", "order=TL-20271"]);
  });
});

describe("the sample shop", () => {
  it("is the same for the same seed and different for another", () => {
    expect(background(7)).toEqual(background(7));
    expect(background(7)).not.toEqual(background(8));
  });
  it("never reuses an id, also with a test person's records added", () => {
    for (const [n, p] of PEOPLE.entries()) {
      const all = [...background(n + 1).records, ...p.hidden.map((h) => h.record)].map((r) => `${r.system}/${r.id}`);
      expect(new Set(all).size, p.id).toBe(all.length);
    }
  });
  it("has an answer key that fits the records it describes", () => {
    for (const p of PEOPLE) for (const h of p.hidden) for (const w of h.words) expect(h.record.body, `${p.id} ${h.record.id}`).toContain(w);
  });
  it("knows whose name a record is filed under", () => {
    const shalini = PEOPLE.find((p) => p.id === "phone-only");
    expect(shalini?.hidden.map((h) => filedUnder(h.record))).toEqual(["S Rao", "S Rao", undefined, undefined, undefined]);
  });
});

describe("changing records", () => {
  it("takes out exact words only, and refuses words that are not there", () => {
    expect(redactText("My friend Kavya Raman and Kavya's cat", ["Kavya", "Kavya Raman"])).toBe("My friend [removed] and [removed]'s cat");
    expect(() => redactText("abc", ["xyz"])).toThrow(/word for word/);
  });
  it("does a change once however often it is asked", async () => {
    const db = await openPglite();
    await addRecords(db, "s", [{ system: "chats", id: "CH-1", kind: "chat", title: "", body: "Ann and Ann" }]);
    const op = { key: "k", runId: "r", shopId: "s", system: "chats" as const, recordId: "CH-1", action: "redact" as const, words: ["Ann"] };
    expect(await applyOnce(db, op)).toBe("done");
    expect(await applyOnce(db, op)).toBe("already done");
    expect((await allRecords(db, "s"))[0]?.body).toBe("[removed] and [removed]");
    // A change that can't be made leaves no note that it was.
    await expect(applyOnce(db, { ...op, key: "k2", words: ["nobody"] })).rejects.toThrow();
    expect(await db.q("select 1 from ops where op_key = 'k2'")).toHaveLength(0);
    await db.close();
  });
  it("tells a tidy edit from one that took too much", () => {
    expect(onlyLost("call Aman on 555 now", "call [removed] now", ["Aman on 555"])).toBe(true);
    expect(onlyLost("call Aman on 555 now", "call [removed] on [removed] now", ["Aman on 555"])).toBe(true);
    expect(onlyLost("The lid is a little tight. Aman says it will loosen with use.", "[removed]", ["Aman"])).toBe(false);
  });
});

describe("the final check", () => {
  const kavya = PEOPLE[0]!;
  const records = [...background(3).records, ...kavya.hidden.map((h) => h.record)];
  const known = [...fromRequest(kavya.request), { kind: "order" as const, value: "TL-20117", from: "" }, { kind: "customer_id" as const, value: "C-2017", from: "" }, { kind: "handle" as const, value: "kavi_r", from: "" }];
  const plan: PlanItem[] = kavya.hidden.map((h) => ({
    system: h.record.system, id: h.record.id, title: "", why: "", quotes: [], rule: "", look: 0,
    words: h.words, action: h.relation === "about" ? "erase" : h.relation === "tax" ? "keep" : "redact",
  }));
  const after = records.flatMap((r) => {
    const item = plan.find((i) => i.id === r.id && i.system === r.system);
    if (!item) return [r];
    return item.action === "erase" ? [] : [{ ...r, body: redactText(r.body, item.words) }];
  });
  const before = photograph(records);

  it("is clean when everything was done, and counts the records it left alone", () => {
    const result = sweep({ now: after, known, plan, before });
    expect(result).toMatchObject({ clean: true, left: [], notErased: [], notRemoved: [], others: { changed: [], missing: [], arrived: [] } });
    expect(result.others.unchanged).toBe(records.length - plan.length);
    expect(result.kept).toHaveLength(1);
  });
  it("finds a record that was missed, one that came back and one that arrived later", () => {
    const chat = kavya.hidden[4]!.record;
    expect(sweep({ now: [...after, chat], known, plan, before })).toMatchObject({ clean: false, notErased: ["chats/CH-511"] });
    const late = { ...chat, id: "CH-999", body: "call me on 550 124 8213" };
    expect(sweep({ now: [...after, late], known, plan, before })).toMatchObject({ clean: false, left: [{ id: "CH-999", kinds: ["phone"] }], others: { arrived: ["chats/CH-999"] } });
  });
  it("notices when somebody else's record changed or vanished", () => {
    const [victim, other] = background(3).records;
    const hurt = after.filter((r) => r.id !== victim!.id).map((r) => (r.id === other!.id && r.system === other!.system ? { ...r, body: `${r.body} ` } : r));
    const result = sweep({ now: hurt, known, plan, before });
    expect(result.others.missing).toHaveLength(1);
    expect(result.others.changed).toHaveLength(1);
  });
});

describe("the answer key stays secret", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
  it("is not imported or queried by the agent, the shop, the rule book or the final check", () => {
    for (const file of [...files("src/agent"), ...files("src/shop"), ...files("src/check"), "src/policy.ts"]) expect(readFileSync(file, "utf8"), file).not.toMatch(/answer-key\/|\bsealed\b/);
  });
  it("finds the holder of every identifier in its own record", () => {
    for (const p of PEOPLE) for (const i of fromRequest(p.request)) if (i.kind === "email" && p.hidden.some((h) => h.record.body.includes(i.value))) expect(p.hidden.some((h) => holds(h.record, i))).toBe(true);
  });
});
