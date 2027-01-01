"use client";

import { Check, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Marked, View } from "@/src/demo";
import { cn } from "@/lib/utils";

const NUMBER = new Intl.NumberFormat("en-IN");

export function Receipt({ run, marked, onMark, onOpenHidden }: { run: View; marked: Marked | null; onMark: () => void; onOpenHidden: (index: number) => void }) {
  const r = run.receipt;
  if (!r) return null;
  const s = r.sweep;
  const facts: [string, string, boolean][] = [
    [`${s.left} left without a reason`, `Code compared ${NUMBER.format(s.looked.records)} records with ${s.looked.identifiers} ways this person appears.`, s.left === 0 && s.notErased.length === 0 && s.notRemoved.length === 0],
    [`${NUMBER.format(s.others.unchanged)} of ${NUMBER.format(s.others.total)} other records unchanged`, "Compared letter for letter with the photograph taken before the first deletion.", s.others.unchanged === s.others.total],
    [`${r.erased} deleted, ${r.edited} edited, ${r.keptForTax} kept for tax`, "Kept invoices lost the phone number and the email.", true],
    [r.timesStopped === 0 ? "Never stopped" : `Stopped ${r.timesStopped === 1 ? "once" : `${r.timesStopped} times`}, and finished`, "Each deletion is done once, however often a worker dies.", true],
    ["The agent forgot them too", "Its notes, quotes and the letter are deleted. Only one-way fingerprints stay.", r.forgot],
  ];
  return (
    <section aria-labelledby="receipt-title" className="rounded-xl border bg-card">
      <div className="border-b p-5">
        <h2 id="receipt-title" className="text-lg font-semibold">{s.clean ? "Gone for good" : "A person should look at this"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">Checked by plain code, not by the model.</p>
      </div>
      <ul className="divide-y">
        {facts.map(([title, text, ok]) => (
          <li key={title} className="flex gap-3 px-5 py-3.5">
            {ok ? <Check aria-label="Passed" className="mt-0.5 size-4 shrink-0 text-ok" /> : <TriangleAlert aria-label="Look here" className="mt-0.5 size-4 shrink-0 text-warn" />}
            <div><p className="text-sm font-medium tabular-nums">{title}</p><p className="text-sm text-pretty text-muted-foreground">{text}</p></div>
          </li>
        ))}
      </ul>
      <div className="border-t p-5">
        {marked ? (
          <div>
            <h3 className="text-sm font-medium tabular-nums">Answer key: {marked.score.right} of {marked.score.hidden} right, {marked.score.harmed.length} of somebody else’s harmed</h3>
            <ul className="mt-3 grid gap-1.5 text-sm">
              {marked.hidden.filter((h) => h.relation !== "other").map((h) => {
                const line = marked.score.lines.find((l) => l.key === `${h.system}/${h.id}`);
                return (
                  <li key={`${h.system}/${h.id}`} className="flex items-baseline justify-between gap-3">
                    <button type="button" className="font-mono text-xs underline decoration-border underline-offset-4 hover:decoration-foreground" onClick={() => onOpenHidden(marked.hidden.indexOf(h))}>{h.id}</button>
                    <span className={cn("text-right", line?.ok ? "text-muted-foreground" : "font-medium text-danger")}>{line?.ok ? line.got : `missed: ${line?.got ?? "unknown"}`}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-64 text-sm text-muted-foreground">The agent never saw what you hid. Open the key and compare.</p>
            <Button onClick={onMark}>Open the Answer Key</Button>
          </div>
        )}
      </div>
    </section>
  );
}
