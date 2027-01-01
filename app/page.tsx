import { StartForm } from "@/components/start-form";
import { PEOPLE } from "@/src/answer-key/people";

export default function Page() {
  return (
    <div className="grid grid-cols-1 gap-10 py-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:py-16">
      <section>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Hide someone in this shop. The agent has to make them disappear.</h1>
        <p className="mt-5 max-w-prose text-pretty text-muted-foreground">
          When a customer says “delete my data”, somebody has to dig through orders, chats, emails, a courier’s spreadsheet and log files, and hope nothing was missed. This agent does the digging, asks before it deletes, and then plain code checks that nothing is left.
        </p>
        <ol className="mt-8 grid gap-4 text-sm">
          {[
            ["Hide", "Pick a made-up customer, or write your own into the shop’s records."],
            ["Pull the plug", "Stop the worker while it is deleting. Another one picks up the same job."],
            ["Open the key", "Compare what you hid with what it found, record by record."],
          ].map(([title, text], n) => (
            <li key={title} className="flex gap-3">
              <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full border font-mono text-xs">{n + 1}</span>
              <span><strong className="font-medium">{title}.</strong> <span className="text-muted-foreground">{text}</span></span>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-muted-foreground">The shop, Tamarind Lane, and everyone in it are made up. Each visit gets its own copy, which is deleted after 24 hours.</p>
      </section>
      <StartForm people={PEOPLE.map((p) => ({ id: p.id, name: p.request.name, trap: p.trap, letter: p.request.letter }))} />
    </div>
  );
}
