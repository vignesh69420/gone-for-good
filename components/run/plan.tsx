"use client";

import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from "@ui-sdk/react/alert-dialog";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import type { View } from "@/src/demo";
import { SYSTEM_INFO } from "@/src/shop/systems";

type Item = View["plan"][number];
const GROUPS: { action: Item["action"]; title: string; note: string }[] = [
  { action: "ask", title: "You decide", note: "Nothing in the shop settles whose these are." },
  { action: "erase", title: "Delete", note: "Their own records." },
  { action: "redact", title: "Remove the words, keep the record", note: "Somebody else’s records that name them." },
  { action: "keep", title: "Keep for tax", note: "Invoices stay, without the phone number and email." },
  { action: "leave", title: "Leave alone", note: "Looked like theirs, and isn’t." },
];
const keyOf = (i: Item) => `${i.system}/${i.id}`;

export function Plan({ run, onApprove, onOpen }: { run: View; onApprove: (answers: Record<string, "erase" | "leave">, spare: string[]) => void; onOpen: (i: Item) => void }) {
  const [answers, setAnswers] = useState<Record<string, "erase" | "leave">>({});
  const [spare, setSpare] = useState<Set<string>>(new Set());
  const asks = run.plan.filter((i) => i.action === "ask");
  const open = asks.filter((i) => !answers[keyOf(i)]).length;
  const erase = run.plan.filter((i) => i.action === "erase" && !spare.has(keyOf(i))).length + Object.values(answers).filter((a) => a === "erase").length;
  const edit = run.plan.filter((i) => (i.action === "redact" || i.action === "keep") && i.words.length > 0 && !spare.has(keyOf(i))).length;

  return (
    <section aria-labelledby="plan-title" className="rounded-xl border bg-card">
      <div className="border-b p-5">
        <h2 id="plan-title" className="text-lg font-semibold">The plan. Nothing has been deleted yet.</h2>
        <p className="mt-1 text-sm text-muted-foreground">{run.plan.length === 0 ? "The shop holds nothing about this person." : "Each line says why, in words copied from the record."}</p>
      </div>
      <div className="max-h-[min(28rem,42dvh)] overflow-y-auto overscroll-contain">
        {GROUPS.map(({ action, title, note }) => {
          const items = run.plan.filter((i) => i.action === action);
          if (items.length === 0) return null;
          return (
            <div key={action} className="border-b p-5 last:border-b-0">
              <h3 className="text-sm font-medium">{title} <span className="text-muted-foreground tabular-nums">{items.length}</span></h3>
              <p className="text-xs text-muted-foreground">{note}</p>
              <ul className="mt-3 grid grid-cols-1 gap-3">
                {items.map((item) => {
                  const key = keyOf(item);
                  return (
                    <li key={key} className="text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <button type="button" className="font-mono text-xs underline decoration-border underline-offset-4 hover:decoration-foreground" onClick={() => onOpen(item)}>{item.id}</button>
                        {(action === "erase" || action === "redact") && (
                          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <input type="checkbox" className="size-3.5 accent-primary" checked={!spare.has(key)} onChange={(e) => { const next = new Set(spare); if (e.currentTarget.checked) next.delete(key); else next.add(key); setSpare(next); }} />
                            include
                          </label>
                        )}
                      </div>
                      <p className="mt-0.5 text-pretty">{item.why}</p>
                      {(item.words.length > 0 || item.quotes.length > 0) && (
                        <p className="mt-1 truncate text-xs text-muted-foreground">{SYSTEM_INFO[item.system].name}: {(item.words.length > 0 ? item.words : item.quotes).map((q) => `“${q}”`).join(", ")}</p>
                      )}
                      {action === "ask" && (
                        <Segmented<"erase" | "leave" | ""> label={`${item.id}: is it theirs?`} className="mt-2" value={answers[key] ?? ""} onChange={(value) => value && setAnswers({ ...answers, [key]: value })} options={[{ value: "erase", label: "Theirs, delete it" }, { value: "leave", label: "Leave it" }]} />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t p-5">
        <p className="text-sm text-muted-foreground">{open > 0 ? `${open} still for you to decide. Unanswered ones are left alone.` : `${erase} to delete, ${edit} to edit.`}</p>
        <AlertDialog>
          <AlertDialogTrigger className={buttonVariants()}>Approve the Plan</AlertDialogTrigger>
          <AlertDialogBackdrop className="fixed inset-0 bg-black/50" />
          <AlertDialogContent className="fixed top-1/2 left-1/2 m-0 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-card p-6 text-foreground shadow-xl">
            <AlertDialogTitle className="text-lg font-semibold">Delete {erase} and edit {edit} records?</AlertDialogTitle>
            <AlertDialogDescription className="mt-2 text-sm text-muted-foreground">This can’t be undone. Every other record is photographed first, so the final check can prove that none of them changed.</AlertDialogDescription>
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialogClose className={buttonVariants({ variant: "outline" })}>Go Back</AlertDialogClose>
              <AlertDialogClose value="confirm" className={buttonVariants()} onClick={() => onApprove(answers, [...spare])}>Delete Them</AlertDialogClose>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}
