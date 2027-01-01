"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { cn } from "@/lib/utils";

export function Segmented<T extends string>({ label, value, onChange, options, className }: { label: string; value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return (
    <SegmentedControl aria-label={label} value={value} onValueChange={(next) => next && onChange(next as T)} className={cn("inline-flex rounded-lg border bg-muted p-0.5", className)}>
      <SegmentedControlIndicator className="hidden" />
      {options.map((o) => (
        <SegmentedControlItem key={o.value} value={o.value} className="h-7 rounded-md border border-transparent px-3 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground data-checked:border-border data-checked:bg-background data-checked:text-foreground">
          {o.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
