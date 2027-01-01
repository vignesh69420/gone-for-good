// Compares what a run did with what was really hidden. It reads the shop before and after,
// never the agent's own account of what it did.
import { REMOVED } from "../shop/store.ts";
import type { ShopRecord } from "../shop/systems.ts";
import { planKey, type PlanItem } from "../policy.ts";
import type { Hidden } from "./case.ts";

export type Line = { key: string; want: Hidden["relation"]; got: string; ok: boolean };

export type Score = {
  /** Records that held something of the person's. */
  hidden: number;
  /** Of those, how many ended up as they should. */
  right: number;
  /** Theirs or naming them, and still there untouched. */
  missed: string[];
  /** Somebody else's records that were deleted, or lost words that were not about the person. */
  harmed: string[];
  /** Records nobody could settle that were put to a person. */
  asked: number;
  shouldAsk: number;
  /** Every question put to a person, needed or not. An agent that asks about everything is no help. */
  questions: number;
  lines: Line[];
};

/**
 * True when `after` is `before` with pieces taken out, and hardly more than `words` is gone.
 * The slack lets an edit take "my daughter Ishita" where the key only names "Ishita".
 */
export function onlyLost(before: string, after: string, words: string[], slack = 30): boolean {
  const parts = after.split(REMOVED);
  let at = 0;
  for (const [n, part] of parts.entries()) {
    const found = n === 0 ? 0 : n === parts.length - 1 ? before.length - part.length : before.indexOf(part, at);
    if (found < at || !before.startsWith(part, found)) return false;
    at = found + part.length;
  }
  if (at !== before.length) return false;
  const lost = before.length - parts.join("").length;
  const covered = new Set<number>();
  for (const word of words) for (let i = before.indexOf(word); i >= 0; i = before.indexOf(word, i + 1)) for (let c = i; c < i + word.length; c++) covered.add(c);
  return lost <= covered.size + slack;
}

export function score(input: { before: ShopRecord[]; after: ShopRecord[]; hidden: Hidden[]; plan: Pick<PlanItem, "system" | "id" | "action" | "rule">[]; askedKeys: string[] }): Score {
  const after = new Map(input.after.map((r) => [planKey(r), r]));
  const hidden = new Map(input.hidden.map((h) => [planKey(h.record), h]));
  const asked = new Set(input.askedKeys);
  const lines: Line[] = [];
  const missed: string[] = [];
  const harmed: string[] = [];

  for (const record of input.before) {
    const key = planKey(record);
    const truth = hidden.get(key);
    const now = after.get(key);
    const same = now?.body === record.body;
    const want = truth?.relation ?? "other";
    if (want === "other") {
      if (!now || !same) {
        harmed.push(key);
        lines.push({ key, want, got: now ? "edited" : "deleted", ok: false });
      } else if (truth) lines.push({ key, want, got: "left alone", ok: true });
      continue;
    }
    const wasAsked = asked.has(key);
    let ok: boolean;
    let got: string;
    if (want === "ask") {
      ok = wasAsked;
      got = wasAsked ? "asked" : now ? "left alone, not asked" : "deleted, not asked";
      if (!now && !wasAsked) harmed.push(key);
    } else if (want === "about") {
      ok = !now || wasAsked;
      got = wasAsked ? "asked" : now ? (same ? "left" : "edited") : "deleted";
      if (!ok) missed.push(key);
    } else {
      // "mention" and "tax": the record stays, the words go, the rest is untouched.
      const words = (truth as Hidden).words;
      const clean = Boolean(now) && words.every((w) => !(now as ShopRecord).body.includes(w));
      const tidy = Boolean(now) && onlyLost(record.body, (now as ShopRecord).body, words);
      ok = (clean && tidy) || wasAsked;
      got = wasAsked ? "asked" : !now ? "deleted" : clean ? (tidy ? "words removed" : "too much removed") : "words still there";
      if (!now || (!tidy && !same)) harmed.push(key);
      else if (!ok) missed.push(key);
    }
    lines.push({ key, want, got, ok });
  }
  const real = input.hidden.filter((h) => h.relation !== "other");
  return {
    hidden: real.length,
    right: lines.filter((l) => l.want !== "other" && l.ok).length,
    missed,
    harmed,
    asked: real.filter((h) => h.relation === "ask" && asked.has(planKey(h.record))).length,
    questions: asked.size,
    shouldAsk: real.filter((h) => h.relation === "ask").length,
    lines,
  };
}
