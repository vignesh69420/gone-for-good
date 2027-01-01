import type { Metadata } from "next";
import { getDb } from "@/src/db";
import { rounds, total, type Graded, type ScoreRow } from "@/src/evals";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Scores · Gone for Good" };

const percent = (right: number, of: number) => (of === 0 ? "–" : new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 0 }).format(right / of));
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function Side({ title, rows }: { title: string; rows: Graded[] }) {
  const t = total(rows);
  return (
    <div className="rounded-xl border bg-card p-5">
      <h3 className="text-sm font-medium">{title}</h3>
      <dl className="mt-4 grid grid-cols-2 gap-4">
        <div><dt className="text-xs text-muted-foreground">Handled right</dt><dd className="mt-1 text-3xl font-semibold tabular-nums">{percent(t.right, t.hidden)}</dd><dd className="text-xs text-muted-foreground tabular-nums">{t.right} of {t.hidden} records</dd></div>
        <div><dt className="text-xs text-muted-foreground">Strangers’ records harmed</dt><dd className={cn("mt-1 text-3xl font-semibold tabular-nums", t.harmed > 0 && "text-danger")}>{t.harmed}</dd><dd className="text-xs text-muted-foreground tabular-nums">across {t.people} people</dd></div>
        <div className="col-span-2 text-sm text-muted-foreground tabular-nums">{t.questions} {t.questions === 1 ? "question" : "questions"} put to a person</div>
      </dl>
    </div>
  );
}

const Cell = ({ g }: { g: Graded }) => (
  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
    {g.status !== "done" ? <span className="text-danger">did not finish</span> : <>{g.score.right}/{g.score.hidden}{g.score.harmed.length > 0 && <span className="text-danger">, {g.score.harmed.length} harmed</span>}</>}
  </td>
);

function People({ title, rows }: { title: string; rows: ScoreRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"><Side title="This agent" rows={rows.map((r) => r.agent)} /><Side title="A plain search-and-delete script" rows={rows.map((r) => r.script)} /></div>
      <div className="mt-4 overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[34rem] text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground"><tr><th scope="col" className="px-3 py-2 font-medium">Person</th><th scope="col" className="px-3 py-2 font-medium">What makes it hard</th><th scope="col" className="px-3 py-2 text-right font-medium">Agent</th><th scope="col" className="px-3 py-2 text-right font-medium">Script</th></tr></thead>
          <tbody className="divide-y">
            {rows.map((r) => <tr key={r.person}><td className="px-3 py-2 whitespace-nowrap">{r.name}</td><td className="px-3 py-2 text-muted-foreground">{r.trap}</td><Cell g={r.agent} /><Cell g={r.script} /></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default async function Page() {
  const all = await rounds(await getDb());
  const latest = all[0];
  return (
    <div className="py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Scores</h1>
      <p className="mt-3 max-w-prose text-pretty text-muted-foreground">Each made-up person is hidden in a fresh shop, and the agent runs with the real model. A record counts as right when it is deleted, edited, kept or asked about as its answer key says. The marking reads the shop before and after, never the agent’s own account. <a href="/api/scores" className="underline underline-offset-4 hover:text-foreground">Every record, as JSON</a></p>
      {latest ? (
        <>
          <p className="mt-3 text-sm text-muted-foreground">Latest round: {day.format(new Date(latest.at))} IST</p>
          <People title="People it had never seen" rows={latest.rows.filter((r) => r.unseen)} />
          <People title="People it was built with" rows={latest.rows.filter((r) => !r.unseen)} />
          {all.length > 1 && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold">Earlier rounds</h2>
              <ul className="mt-3 grid gap-1.5 text-sm text-muted-foreground">
                {all.slice(1).map((r) => { const t = total(r.rows.map((x) => x.agent)); return <li key={r.batch} className="tabular-nums">{day.format(new Date(r.at))}: {t.right} of {t.hidden} right, {t.harmed} harmed, {t.people} people</li>; })}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p className="mt-8 rounded-xl border p-5 text-sm text-muted-foreground">No round has been run with the real model yet.</p>
      )}
    </div>
  );
}
