"use client";

import { Select as SelectPrimitive, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function Select<T extends string>({ label, value, onChange, options, className }: { label?: string; value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return (
    <SelectPrimitive value={value} onValueChange={(next) => next && onChange(next as T)} items={options}>
      <SelectTrigger aria-label={label} className={cn("flex h-9 items-center justify-between gap-2 rounded-lg border border-input/60 bg-background px-3 text-left text-sm hover:border-input", className)}>
        <SelectValue className="truncate" />
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </SelectTrigger>
      <SelectContent className="z-50 max-h-80 min-w-(--anchor-width) overflow-y-auto rounded-lg border bg-card p-1 text-foreground shadow-lg">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="cursor-default rounded-md px-2 py-1.5 text-sm data-highlighted:bg-muted data-selected:font-medium">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectPrimitive>
  );
}
