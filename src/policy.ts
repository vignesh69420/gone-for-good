// The shop's rule book: what happens to a record once it is known whose it is.
// Plain code, so a model can't talk its way round it.
import { filedUnder, holds, isStrong, type Identifier } from "./agent/identifiers.ts";
import type { Finding } from "./agent/find.ts";
import { hasWords } from "./shop/text.ts";
import type { ShopRecord, SystemId } from "./shop/systems.ts";

export type Action = "erase" | "redact" | "keep" | "ask" | "leave";

export type PlanItem = {
  system: SystemId;
  id: string;
  title: string;
  action: Action;
  why: string;
  quotes: string[];
  /** The exact words to take out, for "redact" and for the parts of a kept record the law doesn't ask for. */
  words: string[];
  /** Who or what decided: a rule in this file, or a reader's verdict. */
  rule: string;
  /** Which look this came from: 0 for the first plan, 1 for what the final check sent back, and so on. */
  look: number;
  /** True when a person at the shop settled it. */
  byPerson?: boolean;
};

export const TAX_RULE = {
  id: "tax-invoice",
  text: "Tax invoices stay until 72 months after the annual return is due. The phone number and email on them are not needed for that, so they go.",
  law: "CGST Act, 2017, section 36",
  link: "https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html",
};

const invoiceContacts = (record: ShopRecord): string[] => {
  const data = JSON.parse(record.body) as { phone?: string; email?: string };
  return [data.phone, data.email].filter((v): v is string => Boolean(v));
};

export function planFor(finding: Finding, record: ShopRecord, look = 0): PlanItem {
  const base = { system: record.system, id: record.id, title: record.title, why: finding.why, quotes: finding.quotes, words: [] as string[], look };
  if (finding.verdict === "unsure") return { ...base, action: "ask", rule: "A person decides when the readers can't settle it." };
  if (finding.verdict === "not_them") return { ...base, action: "leave", rule: "It belongs to somebody else." };
  if (finding.verdict === "mentions") return { ...base, action: "redact", words: finding.remove, rule: "Somebody else's record stays. Only the words about this customer go." };
  if (record.kind === "invoice") return { ...base, action: "keep", words: invoiceContacts(record), rule: TAX_RULE.text };
  return { ...base, action: "erase", rule: "The customer's own records are deleted." };
}

/** What changes in the shop: a deletion, a redaction, or the trimming of a kept invoice. */
export const changes = (item: PlanItem) => item.action === "erase" || ((item.action === "redact" || item.action === "keep") && item.words.length > 0);

export const planKey = (i: { system: string; id: string }) => `${i.system}/${i.id}`;

/** The names a record may be filed under and still be this person's without a second look. */
export function filedUnderKnownName(record: ShopRecord, known: Identifier[]): boolean {
  const name = filedUnder(record);
  if (!name) return true;
  const same = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" }) === 0;
  return known.some((i) => (i.kind === "name" || i.kind === "nickname") && same(i.value, name));
}

/**
 * The identifiers that somebody else also has on file, so that finding one proves nothing by itself:
 * a family's phone number, an address two flatmates share, the number of an order someone else placed.
 */
export function shared(known: Identifier[], records: Iterable<ShopRecord>, isTheirs: (key: string) => boolean | undefined): Set<Identifier> {
  const onFile = [...records].filter((r) => ["customer", "order", "invoice", "row"].includes(r.kind) && isTheirs(planKey(r)) === false);
  const out = new Set<Identifier>();
  for (const i of known) {
    if (i.kind === "phone" || i.kind === "email" || i.kind === "address") {
      if (onFile.some((r) => holds(r, i))) out.add(i);
    } else if (i.kind === "order" || i.kind === "customer_id") {
      if (isTheirs(`orders/${i.value}`) === false) out.add(i);
    }
  }
  return out;
}

/**
 * Words a reader wants taken out of somebody else's record, less the contacts that are that somebody's too.
 * A mother and daughter with one phone number: the daughter's request can't take the number off the mother's parcel.
 */
export function wordsToTake(words: string[], known: Identifier[], records: Iterable<ShopRecord>, verdictOf: (key: string) => Finding["verdict"] | undefined): string[] {
  const names = known.filter((i) => i.kind === "name" || i.kind === "nickname");
  const contacts = known.filter((i) => i.kind === "phone" || i.kind === "email" || i.kind === "address");
  const others = [...records].filter((r) => {
    const verdict = verdictOf(planKey(r));
    if (verdict === "about" || verdict === "unsure") return false;
    const name = filedUnder(r);
    return r.kind === "customer" && name !== undefined && !names.some((i) => hasWords(name, i.value));
  });
  const theirsToo = contacts.filter((i) => others.some((r) => holds(r, i)));
  const has = (word: string, i: Identifier) => holds({ system: "mail", id: "", title: "", body: word, kind: "mail" } as ShopRecord, i);
  return words.filter((word) => !theirsToo.some((i) => has(word, i)) || names.some((i) => has(word, i)));
}

/** What ties a record to the customer and to nobody else. */
export const firmTies = (record: ShopRecord, known: Identifier[], notProof: Set<Identifier>) => known.filter((i) => isStrong(i) && !notProof.has(i) && holds(record, i));
