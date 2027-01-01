"use client";

import { ArrowRight, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel, Input, Textarea } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";

type Person = { id: string; name: string; trap: string; letter: string };
type Where = "chats" | "mail" | "deliveries" | "logs";
type Whose = "theirs" | "someone else's";
type Note = { key: number; where: Where; whose: Whose; text: string };

const WHERE: { value: Where; label: string }[] = [
  { value: "chats", label: "Support chat" },
  { value: "mail", label: "Email" },
  { value: "deliveries", label: "Driver’s note" },
  { value: "logs", label: "Log line" },
];
const WHOSE: { value: Whose; label: string }[] = [
  { value: "theirs", label: "Their own" },
  { value: "someone else's", label: "Someone else’s" },
];

export function StartForm({ people }: { people: Person[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"ready" | "own">("ready");
  const [person, setPerson] = useState(people[0]?.id ?? "");
  const [own, setOwn] = useState({ name: "Tara Menon", email: "tara.menon@post.example", phone: "+91 55123 40987" });
  const [notes, setNotes] = useState<Note[]>([
    { key: 1, where: "chats", whose: "theirs", text: "hey its T from Kochi, planter came broken :( my no. is 551 234 0987" },
    { key: 2, where: "mail", whose: "someone else's", text: "Parcel handed to the neighbour. Tara Menon was not at home." },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = people.find((p) => p.id === person);

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = mode === "ready" ? { person } : { own: { ...own, usual: true, notes: notes.filter((n) => n.text.trim()).map(({ where, whose, text }) => ({ where, whose, text })) } };
    try {
      const response = await fetch("/api/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = (await response.json()) as { run?: string; error?: string };
      if (result.run) return router.push(`/r/${result.run}`);
      setError(result.error ?? "The shop did not open. Try again.");
    } catch {
      setError("The shop did not open. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={start} className="h-fit rounded-xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Who wants to be forgotten?</h2>
        <Segmented label="Who to hide" value={mode} onChange={setMode} options={[{ value: "ready", label: "Made-up customer" }, { value: "own", label: "Write my own" }]} />
      </div>

      {mode === "ready" ? (
        <div className="mt-5 grid grid-cols-1 gap-4">
          <div className="grid grid-cols-1 gap-1.5">
            <span className="text-sm font-medium">Customer</span>
            <Select label="Customer" value={person} onChange={setPerson} options={people.map((p) => ({ value: p.id, label: `${p.name}: ${p.trap}` }))} className="w-full" />
          </div>
          {chosen && (
            <figure className="rounded-lg bg-muted p-4 text-sm">
              <figcaption className="text-muted-foreground">Their message to the shop</figcaption>
              <blockquote className="mt-2 text-pretty">{chosen.letter}</blockquote>
            </figure>
          )}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field name="name" className="sm:col-span-2">
              <FieldLabel>Name</FieldLabel>
              <Input required minLength={3} maxLength={60} autoComplete="off" value={own.name} onChange={(e) => setOwn({ ...own, name: e.currentTarget.value })} />
            </Field>
            <Field name="email">
              <FieldLabel>Email</FieldLabel>
              <Input type="email" maxLength={80} autoComplete="off" spellCheck={false} value={own.email} onChange={(e) => setOwn({ ...own, email: e.currentTarget.value })} />
            </Field>
            <Field name="phone">
              <FieldLabel>Phone</FieldLabel>
              <Input type="tel" maxLength={24} autoComplete="off" value={own.phone} onChange={(e) => setOwn({ ...own, phone: e.currentTarget.value })} />
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">They get a customer card, an order, a tax invoice, a parcel and a log line. Now make it hard: write about them anywhere else. Use invented details, not a real person’s.</p>
          {notes.map((note, n) => (
            <fieldset key={note.key} className="grid grid-cols-1 gap-2 rounded-lg border p-3">
              <legend className="sr-only">Record {n + 1}</legend>
              <div className="flex flex-wrap items-center gap-2">
                <Select label={`Record ${n + 1}: where`} value={note.where} onChange={(where) => setNotes(notes.map((x) => (x.key === note.key ? { ...x, where } : x)))} options={WHERE} className="h-8 w-36" />
                <Select label={`Record ${n + 1}: whose record it is`} value={note.whose} onChange={(whose) => setNotes(notes.map((x) => (x.key === note.key ? { ...x, whose } : x)))} options={WHOSE} className="h-8 w-40" />
                <Button type="button" variant="ghost" size="icon" className="ml-auto" aria-label={`Remove record ${n + 1}`} onClick={() => setNotes(notes.filter((x) => x.key !== note.key))}><X aria-hidden /></Button>
              </div>
              <Textarea aria-label={`Record ${n + 1}: text`} maxLength={400} value={note.text} placeholder="hi, it’s T again, about the planter…" onChange={(e) => { const text = e.currentTarget.value; setNotes(notes.map((x) => (x.key === note.key ? { ...x, text } : x))); }} />
            </fieldset>
          ))}
          {notes.length < 5 && (
            <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setNotes([...notes, { key: Math.max(0, ...notes.map((n) => n.key)) + 1, where: "chats", whose: "theirs", text: "" }])}><Plus aria-hidden /> Add a record</Button>
          )}
        </div>
      )}

      <p role="alert" className="mt-4 min-h-5 text-sm text-danger">{error}</p>
      <Button type="submit" size="lg" disabled={busy} className="mt-1 w-full">{busy ? "Opening the shop…" : <>Hide Them and Start <ArrowRight aria-hidden /></>}</Button>
    </form>
  );
}
