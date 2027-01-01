import { SYSTEM_INFO } from "@/src/shop/systems";
import type { View } from "@/src/demo";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = { resumed: "text-ok", failed: "text-danger", again: "text-warn", done: "text-ok", stopped: "text-danger" };

export function Log({ run }: { run: View }) {
  const lines = run.events.filter((e) => e.kind !== "reading").slice(-60).reverse();
  return (
    <section aria-labelledby="log-title" className="rounded-xl border bg-card">
      <h2 id="log-title" className="border-b px-5 py-3 text-sm font-medium">What it is doing</h2>
      <ol aria-live="polite" className="grid max-h-80 gap-2 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
        {lines.length === 0 && <li className="text-muted-foreground">Starting a worker…</li>}
        {lines.map((e) => {
          const ids = e.data.identifiers as { kind: string; value: string }[] | undefined;
          const texts = e.data.query === undefined ? undefined : [e.data.query as string | string[]].flat();
          return (
            <li key={e.id} className={cn("text-pretty", TONE[e.kind])}>
              {e.text}
              {texts && <> for <span className="font-mono text-xs">{texts.map((t) => `“${t}”`).join(", ")}</span></>}
              {e.kind === "read" && typeof e.data.found === "number" && <span className="text-muted-foreground tabular-nums">, {e.data.found} about them</span>}
              {ids && <span className="mt-1 flex flex-wrap gap-1.5">{ids.map((i) => <span key={`${i.kind}${i.value}`} title={i.kind} className="rounded-md bg-accent-soft px-1.5 py-0.5 font-mono text-xs text-foreground">{i.value}</span>)}</span>}
              {e.data.again === true && <span className="text-muted-foreground">, already done before the stop, so not done twice</span>}
            </li>
          );
        })}
      </ol>
      <p className="border-t px-5 py-3 text-xs text-muted-foreground">{run.status === "erasing" ? "Slowed to one record every second and a half, so you have time to pull the plug." : run.standIn ? "The reader is a scripted stand-in, because no model is set up here." : `Readers work side by side in ${Object.keys(SYSTEM_INFO).length} systems. None of them has a delete button.`}</p>
    </section>
  );
}
