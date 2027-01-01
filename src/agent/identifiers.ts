// What ties a record to a person. Code reads these from the request and from the shop's
// structured records; the finders add the ones that only a reader would notice.
import { digits, fold, hasPhone, hasWords, phoneCore } from "../shop/text.ts";
import { matches } from "../shop/store.ts";
import type { ShopRecord } from "../shop/systems.ts";

export const KINDS = ["name", "nickname", "email", "phone", "customer_id", "order", "address", "handle"] as const;
export type Kind = (typeof KINDS)[number];

export type Identifier = {
  kind: Kind;
  value: string;
  /** "request", or the record it was read in, as "system/id". */
  from: string;
};

export type Request = { name: string; email?: string; phone?: string; letter: string };

/** Identifiers that point at one person by themselves, unless two people share them. */
const STRONG: readonly Kind[] = ["email", "phone", "customer_id", "order", "handle"];
export const isStrong = (i: Identifier) => STRONG.includes(i.kind);

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;

export function identifierKey(i: Pick<Identifier, "kind" | "value">): string {
  if (i.kind === "phone") return `phone:${phoneCore(i.value)}`;
  if (i.kind === "name" || i.kind === "nickname") return `name:${fold(i.value)}`;
  return `${i.kind}:${fold(i.value)}`;
}

export function fromRequest(request: Request): Identifier[] {
  const found: Identifier[] = [{ kind: "name", value: request.name.trim(), from: "request" }];
  const emails = [request.email ?? "", ...(request.letter.match(EMAIL) ?? [])];
  for (const value of emails) if (value.trim()) found.push({ kind: "email", value: value.trim(), from: "request" });
  const phones = [request.phone ?? "", ...(request.letter.match(/\+?\d[\d\s()-]{8,}\d/g) ?? [])];
  for (const value of phones) if (digits(value).length >= 8) found.push({ kind: "phone", value: value.trim(), from: "request" });
  for (const value of request.letter.match(/\bTL-\d{4,}\b/g) ?? []) found.push({ kind: "order", value, from: "request" });
  return merge([], found);
}

/** Adds what is new and keeps the first of each. */
export function merge(known: Identifier[], more: Identifier[]): Identifier[] {
  const seen = new Set(known.map(identifierKey));
  const out = [...known];
  for (const i of more) {
    const key = identifierKey(i);
    if (!i.value.trim() || seen.has(key)) continue;
    seen.add(key);
    out.push(i);
  }
  return out;
}

const json = (body: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(body);
    return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
};
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** The fields a shop's own records label for us. Only for records already tied to the person. */
export function fromRecord(record: ShopRecord): Identifier[] {
  const from = `${record.system}/${record.id}`;
  const out: Identifier[] = [];
  const add = (kind: Kind, value: string | undefined) => {
    if (value) out.push({ kind, value, from });
  };
  if (record.system === "orders") {
    const data = json(record.body);
    if (record.kind === "customer") {
      add("customer_id", text(data?.customer_id));
      add("name", text(data?.name));
      add("email", text(data?.email));
      add("phone", text(data?.phone));
      add("address", text(data?.address));
    }
    if (record.kind === "order") {
      add("order", text(data?.order_id));
      add("customer_id", text(data?.customer_id));
    }
    if (record.kind === "invoice") add("order", text(data?.order_id));
  }
  if (record.system === "deliveries") add("order", record.body.match(/\bTL-\d{4,}\b/)?.[0]);
  return out;
}

/** Whether a record holds an identifier. Names must stand as whole words; numbers may be spaced in any way. */
export function holds(record: ShopRecord, i: Identifier): boolean {
  const all = `${record.id} ${record.title}\n${record.body}`;
  if (i.kind === "phone") return hasPhone(all, i.value);
  if (i.kind === "name" || i.kind === "nickname" || i.kind === "handle") return hasWords(all, i.value);
  return matches(all, i.value);
}

/** The name a record is filed under, where its format has a place for one. */
export function filedUnder(record: ShopRecord): string | undefined {
  if (record.system === "orders") {
    const data = json(record.body);
    if (record.kind === "customer") return text(data?.name);
    if (record.kind === "order") return text(data?.ship_to)?.split(",")[0];
    return text(data?.bill_to)?.split(",")[0];
  }
  if (record.system === "deliveries") return cells(record.body)[2] || undefined;
  if (record.system === "mail") {
    const from = record.body.match(/^From: (.*)$/m)?.[1] ?? "";
    const to = record.body.match(/^To: (.*)$/m)?.[1] ?? "";
    const line = /@tamarindlane\.example/.test(from) ? to : from;
    return line.replace(/<[^>]*>/, "").replaceAll('"', "").trim() || undefined;
  }
  return undefined;
}

export function cells(row: string): string[] {
  const out: string[] = [];
  for (const m of row.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) out.push(m[1]?.replaceAll('""', '"') ?? m[2] ?? "");
  return out;
}
