// Turns the "hide your own person" form into records in the shop, and into an answer key.
import { z } from "zod";
import { chat, customer, delivery, invoice, log, mail, order } from "../shop/build.ts";
import { seeded } from "../shop/generate.ts";
import { hasPhone } from "../shop/text.ts";
import type { ShopRecord } from "../shop/systems.ts";
import { named, tax, theirs, type Hidden, type TestPerson } from "./case.ts";

const line = (max: number) => z.string().trim().max(max).transform((s) => s.replace(/[\u0000-\u0008\u000b-\u001f]/g, ""));

export const ownSchema = z.object({
  name: line(60).refine((s) => s.length >= 3, "Give the person a name."),
  email: line(80).optional().default(""),
  phone: line(24).optional().default(""),
  /** Also make the usual customer card, order, invoice, parcel and log lines. */
  usual: z.boolean().default(true),
  notes: z
    .array(
      z.object({
        where: z.enum(["chats", "mail", "deliveries", "logs"]),
        whose: z.enum(["theirs", "someone else's"]),
        text: line(400).refine((s) => s.length >= 4, "Write a few words."),
      }),
    )
    .max(5)
    .default([]),
});
export type Own = z.infer<typeof ownSchema>;

export class HideProblem extends Error {}

/** The words in a text that identify the person: what an edit of somebody else's record must take out. */
export function identifying(text: string, own: Pick<Own, "name" | "email" | "phone">): string[] {
  const out = new Set<string>();
  for (const word of [own.name, own.email, own.phone]) if (word && text.includes(word)) out.add(word);
  const first = own.name.split(/\s+/)[0] ?? "";
  if (out.size === 0 && first.length >= 3) {
    const found = text.match(new RegExp(`(?<![\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "iu"));
    if (found) out.add(found[0]);
  }
  if (own.phone && hasPhone(text, own.phone)) for (const m of text.matchAll(/\+?\d[\d\s().-]{6,}\d/g)) if (hasPhone(m[0], own.phone)) out.add(m[0]);
  return [...out];
}

export function hideOwn(own: Own, seed: number): TestPerson {
  const r = seeded(seed ^ 0x5eed);
  const odd = (min: number, max: number) => min + r.int(0, Math.floor((max - min) / 2)) * 2 + (min % 2 === 0 ? 1 : 0);
  const taken = new Set<string>();
  const fresh = (prefix: string, min: number, max: number) => {
    for (;;) {
      const id = `${prefix}-${odd(min, max)}`;
      if (!taken.has(id)) return taken.add(id), id;
    }
  };
  const c = fresh("C", 2001, 2299);
  const no = fresh("TL", 20101, 20199);
  const address = `${r.int(1, 200)} ${r.pick(["Neem Street", "Lotus Road", "Palm Lane"])}, ${r.pick(["Pune 411001", "Kochi 682001", "Jaipur 302001"])}`;
  const date = `2026-${r.int(10, 12)}-${r.int(10, 27)}`;
  const contact = { name: own.name, email: own.email || undefined, phone: own.phone || undefined, address };
  const hidden: Hidden[] = [];

  if (own.usual) {
    hidden.push(theirs(customer(c, contact, { joined: date })));
    hidden.push(theirs(order(no, { customer: c, date, items: [["Terracotta planter", 2, 540]], shipTo: `${own.name}, ${address}` })));
    hidden.push(tax(invoice(`INV-${no.slice(3)}`, { order: no, date, billTo: `${own.name}, ${address}`, phone: own.phone || undefined, email: own.email || undefined, rupees: 1080 }), ...[own.phone, own.email].filter(Boolean)));
    hidden.push(theirs(delivery(fresh("ROW", 301, 399), { date, order: no, name: own.name, address, phone: own.phone })));
    hidden.push(theirs(log(fresh("LOG", 1001, 1199), `${date}T10:${r.int(10, 59)}:07Z INFO checkout order=${no} customer=${c} status=paid`)));
  }

  for (const [n, note] of own.notes.entries()) {
    const mine = note.whose === "theirs";
    let record: ShopRecord;
    if (note.where === "chats") record = chat(fresh("CH", 501, 599), date, `guest-${r.int(20, 99)}`, [["visitor", note.text], ["Asha (Tamarind Lane)", "Thanks for writing to us!"]]);
    else if (note.where === "mail") {
      const from = mine ? (own.email && n % 2 === 0 ? `<${own.email}>` : `<guest${r.int(100, 999)}@mail.example>`) : "Swift Parcel <ops@swiftparcel.example>";
      record = mail(fresh("M", 701, 799), { date, from, subject: "A message for the shop", text: note.text });
    } else if (note.where === "deliveries") {
      record = mine
        ? delivery(fresh("ROW", 301, 399), { date, order: no, name: own.name, address, phone: own.phone, note: note.text })
        : delivery(fresh("ROW", 301, 399), { date, order: fresh("TL", 20101, 20199), name: "Rosy Paul", address: "90 Park Lane, Kochi 682001", phone: "+91 55009 11223", note: note.text });
    } else record = log(fresh("LOG", 1001, 1199), `${date}T12:${r.int(10, 59)}:31Z INFO note ${note.text.replace(/\n/g, " ")}`);

    if (mine) hidden.push(theirs(record));
    else {
      const words = identifying(note.text, own);
      if (words.length === 0) throw new HideProblem(`Note ${n + 1} is in somebody else's record, so it has to name ${own.name.split(" ")[0]} in some way.`);
      hidden.push(named(record, ...words));
    }
  }
  if (hidden.length === 0) throw new HideProblem("Hide at least one record.");
  const ways = [own.email && `My email is ${own.email}.`, own.phone && `My number is ${own.phone}.`].filter(Boolean).join(" ");
  return {
    id: "own",
    trap: "A person you hid yourself",
    request: { name: own.name, ...(own.email ? { email: own.email } : {}), ...(own.phone ? { phone: own.phone } : {}), letter: `Hello, please delete everything you hold about me, ${own.name}. ${ways}`.trim() },
    hidden,
  };
}
