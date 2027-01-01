// The final check. No model takes part: it looks at the shop's records as they are now.
// It answers two questions. Is anything about this person left that nobody can explain?
// Did any record that is not theirs change?
import { createHash } from "node:crypto";
import { holds, type Identifier } from "../agent/identifiers.ts";
import { firmTies, planKey, shared, type PlanItem } from "../policy.ts";
import { SYSTEMS, type ShopRecord, type SystemId } from "../shop/systems.ts";

export const fingerprint = (r: ShopRecord) => createHash("sha256").update(`${r.kind}\n${r.title}\n${r.body}`).digest("hex").slice(0, 32);

/** A fingerprint of every record, taken when the plan is approved. */
export const photograph = (records: ShopRecord[]): Record<string, string> => Object.fromEntries(records.map((r) => [planKey(r), fingerprint(r)]));

export type Sweep = {
  clean: boolean;
  looked: { records: number; identifiers: number; comparisons: number };
  /** Records that still hold something about the person and have no reason to. */
  left: { system: SystemId; id: string; kinds: string[] }[];
  /** Records that should have been deleted and are still there. */
  notErased: string[];
  /** Records where words that should be gone still stand. */
  notRemoved: string[];
  kept: { system: SystemId; id: string; rule: string }[];
  someoneElses: number;
  others: { total: number; unchanged: number; changed: string[]; missing: string[]; arrived: string[] };
  perSystem: Record<SystemId, { records: number; left: number }>;
};

export function sweep(input: { now: ShopRecord[]; known: Identifier[]; plan: PlanItem[]; before: Record<string, string> }): Sweep {
  const items = new Map(input.plan.map((i) => [planKey(i), i]));
  const now = new Map(input.now.map((r) => [planKey(r), r]));
  const perSystem = Object.fromEntries(SYSTEMS.map((s) => [s, { records: 0, left: 0 }])) as Sweep["perSystem"];

  const notProof = shared(input.known, input.now, (key) => {
    const action = items.get(key)?.action;
    return action === "leave" || action === "redact" ? false : undefined;
  });

  const left: Sweep["left"] = [];
  let someoneElses = 0;
  for (const record of input.now) {
    perSystem[record.system].records++;
    const hits = input.known.filter((i) => holds(record, i));
    if (hits.length === 0) continue;
    const item = items.get(planKey(record));
    if (item?.action === "leave") {
      // The readers' word is enough for a shared name. It is not enough when the customer's own number
      // or email stands there: then a person must have said so.
      const ties = item.byPerson ? [] : firmTies(record, input.known, notProof);
      if (ties.length === 0) {
        someoneElses++;
        continue;
      }
    }
    // A kept invoice may still show the name, the address and the order it belongs to. Nothing else.
    const allowed = item?.action === "keep" ? ["name", "address", "order", "nickname"] : [];
    const bad = hits.filter((i) => !allowed.includes(i.kind) && !(item?.action === "redact" && notProof.has(i)));
    if (bad.length === 0) continue;
    left.push({ system: record.system, id: record.id, kinds: [...new Set(bad.map((i) => i.kind))] });
    perSystem[record.system].left++;
  }

  const notErased = input.plan.filter((i) => i.action === "erase" && now.has(planKey(i))).map(planKey);
  const notRemoved = input.plan
    .filter((i) => i.words.length > 0 && i.action !== "erase")
    .filter((i) => {
      const record = now.get(planKey(i));
      return record && i.words.some((w) => record.body.includes(w) || record.title.includes(w));
    })
    .map(planKey);

  const touched = new Set(input.plan.filter((i) => i.action === "erase" || i.words.length > 0).map(planKey));
  const others = Object.entries(input.before).filter(([key]) => !touched.has(key));
  const missing = others.filter(([key]) => !now.has(key)).map(([key]) => key);
  const changed = others.filter(([key, print]) => now.has(key) && fingerprint(now.get(key) as ShopRecord) !== print).map(([key]) => key);
  const arrived = [...now.keys()].filter((key) => !(key in input.before));

  return {
    clean: left.length === 0 && notErased.length === 0 && notRemoved.length === 0,
    looked: { records: input.now.length, identifiers: input.known.length, comparisons: input.now.length * input.known.length },
    left,
    notErased,
    notRemoved,
    kept: input.plan.filter((i) => i.action === "keep").map((i) => ({ system: i.system, id: i.id, rule: i.rule })),
    someoneElses,
    others: { total: others.length, unchanged: others.length - missing.length - changed.length, changed, missing, arrived },
    perSystem,
  };
}
