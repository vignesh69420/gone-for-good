"use client";

import { Field as FieldPrimitive, FieldDescription as DescriptionPrimitive, FieldLabel as LabelPrimitive } from "@ui-sdk/react/field";
import { Input as InputPrimitive } from "@ui-sdk/react/input";
import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const box = "w-full min-w-0 rounded-lg border border-input/60 bg-background px-3 text-sm placeholder:text-muted-foreground hover:border-input focus-visible:border-ring focus-visible:outline-offset-0";

export const Field = ({ className, ...props }: ComponentProps<typeof FieldPrimitive>) => <FieldPrimitive className={cn("grid gap-1.5", className)} {...props} />;
export const FieldLabel = ({ className, ...props }: ComponentProps<typeof LabelPrimitive>) => <LabelPrimitive className={cn("text-sm font-medium", className)} {...props} />;
export const FieldDescription = ({ className, ...props }: ComponentProps<typeof DescriptionPrimitive>) => <DescriptionPrimitive className={cn("text-xs text-muted-foreground", className)} {...props} />;
export const Input = ({ className, ...props }: ComponentProps<typeof InputPrimitive>) => <InputPrimitive className={cn(box, "h-9", className)} {...props} />;
export const Textarea = ({ className, ...props }: ComponentProps<typeof TextareaPrimitive>) => <TextareaPrimitive className={cn(box, "min-h-16 py-2", className)} {...props} />;
