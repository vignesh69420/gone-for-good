import { Check } from "lucide-react";
import type { View } from "@/src/demo";
import { cn } from "@/lib/utils";

const STAGES = ["Find", "Approve", "Delete", "Prove"] as const;

export function Stages({ run }: { run: View }) {
  const at = run.status === "finding" ? 0 : run.status === "waiting" ? 1 : run.status === "erasing" ? 2 : run.status === "done" ? 4 : run.plan.length > 0 ? 2 : 0;
  return (
    <ol className="flex items-center gap-2 text-sm sm:gap-3">
      {STAGES.map((name, n) => (
        <li key={name} aria-current={n === at ? "step" : undefined} className={cn("flex items-center gap-2", n > at ? "text-muted-foreground" : "", n === at && "font-medium")}>
          {n > 0 && <span aria-hidden className="h-px w-4 bg-border sm:w-8" />}
          {n < at ? <Check aria-label="Done" className="size-4 text-ok" /> : <span aria-hidden className={cn("size-2 rounded-full", n === at ? "bg-accent" : "bg-border")} />}
          {name}
        </li>
      ))}
    </ol>
  );
}
