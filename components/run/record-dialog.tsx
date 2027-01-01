"use client";

import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Shown = { title: string; note?: string; parts: { label?: string; text: string }[] };

/** Records are long single lines of JSON in the Orders system. Spread them out to read. */
export function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

export function RecordDialog({ shown, onClose }: { shown: Shown | null; onClose: () => void }) {
  return (
    <Dialog open={shown !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogBackdrop className="fixed inset-0 bg-black/50" />
      <DialogContent className="fixed top-1/2 left-1/2 m-0 -translate-x-1/2 -translate-y-1/2 max-h-[80dvh] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-xl border bg-card p-6 text-foreground shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle className="text-lg font-semibold">{shown?.title}</DialogTitle>
            {shown?.note && <p className="mt-1 text-sm text-muted-foreground">{shown.note}</p>}
          </div>
          <DialogClose aria-label="Close" className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}><X aria-hidden /></DialogClose>
        </div>
        {shown?.parts.map((part, n) => (
          <div key={part.label ?? n} className="mt-4">
            {part.label && <h3 className="text-xs font-medium text-muted-foreground">{part.label}</h3>}
            <pre className="mt-1 rounded-lg bg-muted p-4 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">{pretty(part.text)}</pre>
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}
