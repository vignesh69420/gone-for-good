"use client";

import { PlugZap, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Marked, View } from "@/src/demo";
import type { ShopRecord, SystemId } from "@/src/shop/systems";
import { Log } from "./log";
import { Plan } from "./plan";
import { Receipt } from "./receipt";
import { RecordDialog, type Shown } from "./record-dialog";
import { ShopMap } from "./shop-map";
import { Stages } from "./stages";

const MOVING = ["finding", "erasing"];

export function RunView({ first }: { first: View }) {
  const [run, setRun] = useState(first);
  const [marked, setMarked] = useState<Marked | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [notice, setNotice] = useState("");
  const [lost, setLost] = useState(false);
  // The server forgets the letter at the end. The page that was open keeps it, so its reader can compare.
  const letter = useRef({ name: first.name, text: first.letter });
  const api = `/api/runs/${run.id}`;

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(api, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
      if (!response.ok) throw new Error();
      setRun((await response.json()) as View);
      setLost(false);
    } catch {
      // The plug takes the whole server process with it, so one failed look is expected.
      setLost(true);
    }
  }, [api]);

  const moving = MOVING.includes(run.status);
  useEffect(() => {
    if (!moving) return;
    let on = true;
    const loop = async () => {
      while (on) {
        await refresh();
        await new Promise((r) => setTimeout(r, 600));
      }
    };
    void loop();
    return () => { on = false; };
  }, [moving, refresh]);

  async function post(path: string, body?: unknown) {
    setNotice("");
    const response = await fetch(`${api}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }).catch(() => null);
    if (!response?.ok) setNotice(((await response?.json().catch(() => null)) as { error?: string } | null)?.error ?? "That did not get through. Try again.");
    await refresh();
  }

  async function open(system: SystemId, id: string) {
    const response = await fetch(`${api}/record?system=${system}&record=${encodeURIComponent(id)}`).catch(() => null);
    if (response?.ok) {
      const record = (await response.json()) as ShopRecord;
      const item = run.plan.find((i) => i.system === system && i.id === id);
      setShown({ title: id, note: item?.why || undefined, parts: [{ text: record.body }] });
    } else setShown({ title: id, note: "This record is gone. There is nothing left to show.", parts: [] });
  }

  async function mark() {
    const response = await fetch(`${api}/mark`).catch(() => null);
    if (response?.ok) setMarked((await response.json()) as Marked);
    else setNotice("The key did not open. Try again.");
  }

  const down = moving && run.kills > 0 && (!run.working || lost) ;
  const hidden = new Set((marked?.hidden ?? []).filter((h) => h.relation !== "other").map((h) => `${h.system}/${h.id}`));

  return (
    <div className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{letter.current.name ? `Forgetting ${letter.current.name}` : "A finished request"}</h1>
          {letter.current.text && <p className="mt-1 max-w-3xl text-sm text-pretty text-muted-foreground">“{letter.current.text}”</p>}
        </div>
        <div className="flex items-center gap-2">
          {moving && <Button variant="danger" disabled={!run.working} onClick={() => post("stop")}><PlugZap aria-hidden /> Pull the Plug</Button>}
          {run.status === "failed" && <Button onClick={() => post("retry")}><RotateCcw aria-hidden /> Try Again</Button>}
          {run.status === "done" && <Link href="/" className={buttonVariants({ variant: "outline" })}>Hide Someone Else</Link>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y py-3">
        <Stages run={run} />
        <p role="status" className={down ? "text-sm font-medium text-danger" : "text-sm text-muted-foreground"}>
          {down ? "The worker is dead. Waiting for another one to notice…" : run.status === "waiting" ? "Waiting for a person" : run.status === "failed" ? "Stopped on an error" : run.status === "done" ? "Finished" : run.kills > 0 ? "A new worker is on it" : "A worker is on it"}
        </p>
      </div>
      <p role="alert" className="text-sm text-danger empty:hidden">{notice || (run.status === "failed" ? run.error : "")}</p>
      <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ShopMap run={run} hidden={hidden} onOpen={open} />
        <div className={cn("grid grid-cols-1 gap-5", (run.status === "waiting" || run.status === "done") && "order-first lg:order-none")}>
          {run.status === "waiting" && <Plan key={run.plan.length} run={run} onApprove={(answers, spare) => post("approve", { answers, spare })} onOpen={(i) => open(i.system, i.id)} />}
          {run.status === "done" && <Receipt run={run} marked={marked} onMark={mark} onOpenHidden={(n) => { const h = marked?.hidden[n]; if (h) setShown({ title: h.id, parts: [{ label: "What you hid", text: h.before }, { label: "What is there now", text: h.after ?? "Nothing. The record is deleted." }] }); }} />}
          <Log run={run} />
        </div>
      </div>
      <RecordDialog shown={shown} onClose={() => setShown(null)} />
    </div>
  );
}
