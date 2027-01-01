// The five systems as the agent's code sees them: search, read, erase, redact.
// The sample shop keeps all five in one database, in one table, apart by `system`.
import type { Db } from "../db.ts";
import { fold, numberRuns } from "./text.ts";
import type { ShopRecord, SystemId } from "./systems.ts";

export type Hit = { id: string; title: string; snippet: string };

const COLUMNS = "system, id, kind, title, body";

export async function allRecords(db: Db, shopId: string, system?: SystemId): Promise<ShopRecord[]> {
  return system
    ? db.q<ShopRecord>(`select ${COLUMNS} from records where shop_id = $1 and system = $2 order by id`, [shopId, system])
    : db.q<ShopRecord>(`select ${COLUMNS} from records where shop_id = $1 order by system, id`, [shopId]);
}

export async function readRecord(db: Db, shopId: string, system: SystemId, id: string): Promise<ShopRecord | undefined> {
  const rows = await db.q<ShopRecord>(`select ${COLUMNS} from records where shop_id = $1 and system = $2 and id = $3`, [shopId, system, id]);
  return rows[0];
}

/** True when the text holds the query: letters anywhere, or four or more digits in any spacing. */
export function matches(text: string, query: string): boolean {
  const number = query.replace(/[\s().+-]/g, "");
  if (/^\d{4,}$/.test(number)) {
    const core = number.length > 10 ? number.slice(-10) : number;
    if (numberRuns(text).some((run) => run.includes(core))) return true;
  }
  const q = fold(query);
  return q.length >= 2 && fold(text).includes(q);
}

export function snippet(body: string, query: string, width = 160): string {
  const at = body.toLowerCase().indexOf(query.toLowerCase());
  const start = at < 0 ? 0 : Math.max(0, at - width / 2);
  const cut = body.slice(start, start + width).replace(/\s+/g, " ");
  return `${start > 0 ? "…" : ""}${cut}${start + width < body.length ? "…" : ""}`;
}

export async function search(db: Db, shopId: string, system: SystemId, query: string, limit = 12): Promise<{ total: number; hits: Hit[] }> {
  const found = (await allRecords(db, shopId, system)).filter((r) => matches(`${r.id} ${r.title}\n${r.body}`, query));
  return { total: found.length, hits: found.slice(0, limit).map((r) => ({ id: r.id, title: r.title, snippet: snippet(r.body, query) })) };
}

export async function addRecords(db: Db, shopId: string, records: ShopRecord[]): Promise<void> {
  for (let i = 0; i < records.length; i += 200) {
    const part = records.slice(i, i + 200);
    const values = part.map((_, n) => `($1, $${n * 5 + 2}, $${n * 5 + 3}, $${n * 5 + 4}, $${n * 5 + 5}, $${n * 5 + 6})`).join(", ");
    await db.q(
      `insert into records (shop_id, system, id, kind, title, body) values ${values}`,
      [shopId, ...part.flatMap((r) => [r.system, r.id, r.kind, r.title, r.body])],
    );
  }
}

export const REMOVED = "[removed]";

/** Takes the exact phrases out of a text. Throws when one of them is not there word for word. */
export function redactText(body: string, words: string[]): string {
  let out = body;
  // Longest first, so "Kavya Raman" goes before "Kavya".
  for (const phrase of [...words].sort((a, b) => b.length - a.length)) {
    if (!phrase.trim()) throw new Error("An empty phrase cannot be removed.");
    if (!body.includes(phrase)) throw new Error(`"${phrase}" is not in the record word for word.`);
    out = out.split(phrase).join(REMOVED);
  }
  return out;
}

/**
 * Deletes a record, or takes words out of it, exactly once for an operation key.
 * The note that it happened and the change itself are saved together, so a worker that
 * dies in between leaves neither, and one that comes back does not do it twice.
 */
export async function applyOnce(
  db: Db,
  op: { key: string; runId: string; shopId: string; system: SystemId; recordId: string; action: "erase" | "redact"; words?: string[] },
): Promise<"done" | "already done"> {
  return db.tx(async (tx) => {
    const claimed = await tx.q(
      "insert into ops (op_key, run_id, shop_id, system, record_id, action) values ($1, $2, $3, $4, $5, $6) on conflict (op_key) do nothing returning op_key",
      [op.key, op.runId, op.shopId, op.system, op.recordId, op.action],
    );
    if (claimed.length === 0) return "already done";
    if (op.action === "erase") {
      await tx.q("delete from records where shop_id = $1 and system = $2 and id = $3", [op.shopId, op.system, op.recordId]);
    } else {
      const record = await readRecord(tx, op.shopId, op.system, op.recordId);
      if (!record) throw new Error(`${op.recordId} is no longer there.`);
      const words = op.words ?? [];
      const title = words.reduce((t, w) => t.split(w).join(REMOVED), record.title);
      await tx.q("update records set body = $4, title = $5, version = version + 1 where shop_id = $1 and system = $2 and id = $3", [
        op.shopId, op.system, op.recordId, redactText(record.body, words), title,
      ]);
    }
    return "done";
  });
}
