// Scores the live agent, with the real model, on the people listed in evals/batch.json.
// The schedule calls this every minute and takes the rounds in that file in order. Each person counts
// as one of the day's runs, and the last ten of a day are left for visitors.
import batch from "../evals/batch.json" with { type: "json" };
import { gatewayModel } from "./agent/model.ts";
import { PEOPLE } from "./answer-key/people.ts";
import type { Score } from "./answer-key/score.ts";
import { UNSEEN } from "./answer-key/unseen.ts";
import type { Db } from "./db.ts";
import { sendMarks } from "./agent/story.ts";
import { DAILY_RUNS, spendOne } from "./demo.ts";
import { runPerson, runPersonWithScript, type Outcome } from "./harness.ts";
import { planKey } from "./policy.ts";

const ALL = [...PEOPLE.map((person, n) => ({ person, seed: n + 1, unseen: false })), ...UNSEEN.map((person, n) => ({ person, seed: n + 101, unseen: true }))];

export type Graded = { score: Score; seconds: number; status: string; error: string | null; plan: { key: string; action: string; why: string; words: string[] }[];
  /** Future AGI's answer to the marks it was sent. */
  traced?: number };
const grade = (o: Outcome): Graded => ({ score: o.score, seconds: o.seconds, status: o.status, error: o.error, plan: o.plan.map((i) => ({ key: planKey(i), action: i.action, why: i.why, words: i.words })) });

const FOR_VISITORS = 10;

/** Takes the next unscored person. False when every round is done or scoring has had its share of the day's runs. */
export async function scoreNext(db: Db): Promise<boolean> {
  for (const round of batch.rounds) {
    const answer = await nextOf(db, round);
    if (answer !== "round done") return answer;
  }
  return false;
}

async function nextOf(db: Db, batch: { id: string; people: string[] }): Promise<boolean | "round done"> {
  for (const { person, seed, unseen } of ALL) {
    if (!batch.people.includes(person.id)) continue;
    // One that was started and never finished, because its worker died, is taken again after five minutes.
    const mine = await db.q(
      `insert into evals (batch, person, unseen, state) values ($1, $2, $3, 'running')
       on conflict (batch, person) do update set started_at = now() where evals.state = 'running' and evals.started_at < now() - interval '5 minutes'
       returning person`,
      [batch.id, person.id, unseen],
    );
    if (mine.length === 0) continue;
    if (!(await spendOne(db, Math.max(0, DAILY_RUNS - FOR_VISITORS)))) {
      await db.q("delete from evals where batch = $1 and person = $2", [batch.id, person.id]);
      return false;
    }
    const agent = await runPerson(db, person, seed, gatewayModel);
    const { right, hidden, harmed, questions } = agent.score;
    const traced = agent.run && (await sendMarks(agent.run.id, person.trap, { right, hidden, harmed: harmed.length, questions }));
    const script = await runPersonWithScript(db, person, seed);
    await db.q("update evals set state = 'done', agent = $3, script = $4 where batch = $1 and person = $2", [batch.id, person.id, JSON.stringify({ ...grade(agent), ...(traced === undefined ? {} : { traced }) }), JSON.stringify(grade(script))]);
    return true;
  }
  return "round done";
}

export type ScoreRow = { person: string; name: string; trap: string; unseen: boolean; agent: Graded; script: Graded };
export type Round = { batch: string; at: string; rows: ScoreRow[] };

/** Every finished round, newest first. */
export async function rounds(db: Db): Promise<Round[]> {
  const rows = await db.q<{ batch: string; person: string; unseen: boolean; agent: Graded; script: Graded; started_at: string }>(
    "select batch, person, unseen, agent, script, started_at from evals where state = 'done' order by started_at desc",
  );
  const out = new Map<string, Round>();
  for (const row of rows) {
    const known = ALL.find((a) => a.person.id === row.person)?.person;
    const round = out.get(row.batch) ?? { batch: row.batch, at: new Date(row.started_at).toISOString(), rows: [] };
    round.rows.push({ person: row.person, name: known?.request.name ?? row.person, trap: known?.trap ?? "", unseen: row.unseen, agent: row.agent, script: row.script });
    out.set(row.batch, round);
  }
  return [...out.values()];
}

export type Shown = { at: string; batch: string; rows: ScoreRow[] };

/** The newest round that covers a whole set of people. Until there is one, the newest that has any of them. */
export function newest(all: Round[], unseen: boolean): Shown | undefined {
  const size = (unseen ? UNSEEN : PEOPLE).length;
  const sets = all.map((r) => ({ at: r.at, batch: r.batch, rows: r.rows.filter((x) => x.unseen === unseen) })).filter((r) => r.rows.length > 0);
  return sets.find((r) => r.rows.length === size) ?? sets[0];
}

export function total(rows: Graded[]) {
  return {
    hidden: rows.reduce((n, r) => n + r.score.hidden, 0),
    right: rows.reduce((n, r) => n + r.score.right, 0),
    harmed: rows.reduce((n, r) => n + r.score.harmed.length, 0),
    questions: rows.reduce((n, r) => n + r.score.questions, 0),
    people: rows.length,
    perfect: rows.filter((r) => r.score.right === r.score.hidden && r.score.harmed.length === 0).length,
  };
}
