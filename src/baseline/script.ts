// What a careful engineer's script would do with the same request: search every system for the exact
// name, email and phone number in the letter, delete what matches, and follow customer and order
// numbers one step. It is here to answer "why an agent, and not a script?" with numbers.
import type { Db } from "../db.ts";
import { fromRecord, fromRequest, holds, merge, type Request } from "../agent/identifiers.ts";
import { allRecords } from "../shop/store.ts";

export async function runScript(db: Db, shopId: string, request: Request): Promise<string[]> {
  let known = fromRequest(request);
  const gone = new Set<string>();
  for (let pass = 0; pass < 2; pass++) {
    for (const record of await allRecords(db, shopId)) {
      if (!known.some((i) => holds(record, i))) continue;
      // It knows the tax rule too: an invoice stays.
      if (record.kind === "invoice") continue;
      gone.add(`${record.system}/${record.id}`);
      known = merge(known, fromRecord(record).filter((i) => i.kind === "customer_id" || i.kind === "order"));
    }
  }
  for (const key of gone) {
    const [system, id] = key.split("/");
    await db.q("delete from records where shop_id = $1 and system = $2 and id = $3", [shopId, system, id]);
  }
  return [...gone];
}
