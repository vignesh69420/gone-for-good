// Omega's step journal, kept in Postgres so a new worker can read what the dead one finished.
// The rules for what may change are Omega's own; this file only stores the result.
import {
  mergeOmegaDurableTaskJournalRecord,
  normalizeOmegaDurableTaskJournalRecord,
  planOmegaDurableTaskRecovery,
  runOmegaDurableTaskEpoch,
  type JsonValue,
  type OmegaDurableTaskJournalFilter,
  type OmegaDurableTaskJournalRecord,
  type OmegaDurableTaskJournalRecordInput,
  type OmegaDurableTaskJournalStore,
} from "@future-agi/omega-core";
import type { Db } from "../db.ts";

export class PostgresJournal implements OmegaDurableTaskJournalStore {
  private readonly db: Db;
  constructor(db: Db) {
    this.db = db;
  }

  async save(input: OmegaDurableTaskJournalRecordInput | OmegaDurableTaskJournalRecord): Promise<OmegaDurableTaskJournalRecord> {
    const record = normalizeOmegaDurableTaskJournalRecord(input);
    return this.db.tx(async (tx) => {
      const rows = await tx.q<{ record: OmegaDurableTaskJournalRecord }>("select record from journal where key = $1 for update", [record.idempotencyKey]);
      const next = mergeOmegaDurableTaskJournalRecord(rows[0]?.record, record);
      await tx.q(
        `insert into journal (key, run_id, epoch_id, step_id, status, record) values ($1, $2, $3, $4, $5, $6)
         on conflict (key) do update set status = excluded.status, record = excluded.record`,
        [next.idempotencyKey, next.taskId, next.epochId, next.stepId, next.status, JSON.stringify(next)],
      );
      return next;
    });
  }

  async get(key: string) {
    const rows = await this.db.q<{ record: OmegaDurableTaskJournalRecord }>("select record from journal where key = $1", [key]);
    return rows[0]?.record;
  }

  async list(filter: OmegaDurableTaskJournalFilter = {}) {
    const rows = await this.db.q<{ record: OmegaDurableTaskJournalRecord }>(
      `select record from journal
       where ($1::text is null or run_id = $1) and ($2::text is null or epoch_id = $2) and ($3::text is null or step_id = $3)
         and ($4::text is null or key = $4) and ($5::text is null or status = $5)
       order by created_at, run_id, epoch_id, step_id`,
      [filter.taskId ?? null, filter.epochId ?? null, filter.stepId ?? null, filter.idempotencyKey ?? null, filter.status ?? null],
    );
    const records = rows.map((r) => r.record).filter((r) => !filter.stepKind || r.stepKind === filter.stepKind);
    return filter.limit === undefined ? records : filter.limit === 0 ? [] : records.slice(-filter.limit);
  }
}

export type Step = { id: string; input: JsonValue; run: (key: string) => Promise<JsonValue> };

/**
 * Runs steps in order, each one saved as it finishes. After a crash the same call replays the
 * finished ones from the journal and takes over the one that was cut off.
 */
export async function runSteps(db: Db, runId: string, epochId: string, steps: Step[]): Promise<{ results: JsonValue[]; replayed: number }> {
  const journal = new PostgresJournal(db);
  const plan = await planOmegaDurableTaskRecovery({ taskId: runId, epochId, journal, staleAfterMs: 0 });
  const receipt = await runOmegaDurableTaskEpoch({
    taskId: runId,
    epochId,
    journal,
    takeOverStepIds: plan.unsafeStartedStepIds,
    steps: steps.map((s) => ({
      stepId: s.id,
      stepKind: "activity" as const,
      input: s.input,
      idempotencyKey: `${runId}:${epochId}:${s.id}`,
      handler: async (context) => ({ result: await s.run(context.idempotencyKey) }),
    })),
  });
  const failed = receipt.steps.find((s) => s.status === "failed");
  if (failed) throw new Error(failed.error ?? `${failed.stepId} failed.`);
  return { results: receipt.steps.map((s) => s.result ?? null), replayed: receipt.counts.replayed };
}
