// Writes records in each system's own format. Used by the shop generator, the test people
// and the "hide a person" form, so a visitor's records look like everyone else's.
import type { ShopRecord } from "./systems.ts";

export type Contact = { name: string; email?: string; phone?: string; address?: string };

export const customer = (id: string, c: Contact, extra: Record<string, unknown> = {}): ShopRecord => ({
  system: "orders",
  id,
  kind: "customer",
  title: `Customer ${id}`,
  body: JSON.stringify({ customer_id: id, name: c.name, email: c.email ?? null, phone: c.phone ?? null, address: c.address ?? null, ...extra }),
});

export type Item = [name: string, qty: number, rupees: number];

export const order = (
  id: string,
  o: { customer: string; date: string; items: Item[]; shipTo: string; note?: string; giftFor?: string },
): ShopRecord => ({
  system: "orders",
  id,
  kind: "order",
  title: `Order ${id}`,
  body: JSON.stringify({
    order_id: id,
    customer_id: o.customer,
    date: o.date,
    items: o.items.map(([name, qty, rupees]) => ({ name, qty, rupees })),
    ship_to: o.shipTo,
    ...(o.giftFor ? { gift_for: o.giftFor } : {}),
    ...(o.note ? { note: o.note } : {}),
  }),
});

export const invoice = (
  id: string,
  i: { order: string; date: string; billTo: string; phone?: string; email?: string; rupees: number },
): ShopRecord => ({
  system: "orders",
  id,
  kind: "invoice",
  title: `Tax invoice ${id}`,
  body: JSON.stringify({
    invoice_no: id,
    order_id: i.order,
    date: i.date,
    bill_to: i.billTo,
    ...(i.phone ? { phone: i.phone } : {}),
    ...(i.email ? { email: i.email } : {}),
    total_rupees: i.rupees,
    gst_rupees: Math.round((i.rupees * 18) / 118),
  }),
});

export const chat = (id: string, date: string, visitor: string, lines: [who: string, text: string][]): ShopRecord => ({
  system: "chats",
  id,
  kind: "chat",
  title: `Chat ${id}`,
  body: [`Chat ${id} · ${date} · visitor "${visitor}"`, ...lines.map(([who, text]) => `${who}: ${text}`)].join("\n"),
});

export const mail = (id: string, m: { date: string; from: string; to?: string; subject: string; text: string }): ShopRecord => ({
  system: "mail",
  id,
  kind: "email",
  title: m.subject,
  body: [
    `Message-ID: <${id.toLowerCase()}@mail.tamarindlane.example>`,
    `Date: ${m.date}`,
    `From: ${m.from}`,
    `To: ${m.to ?? "Tamarind Lane <hello@tamarindlane.example>"}`,
    `Subject: ${m.subject}`,
    "",
    m.text,
  ].join("\n"),
});

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

export const DELIVERY_COLUMNS = ["date", "order", "name", "address", "phone", "driver_note"] as const;

export const delivery = (
  id: string,
  d: { date: string; order: string; name: string; address: string; phone: string; note?: string },
): ShopRecord => ({
  system: "deliveries",
  id,
  kind: "row",
  title: `Row ${id.replace(/^ROW-/, "")}`,
  body: [d.date, d.order, d.name, d.address, d.phone, d.note ?? ""].map(cell).join(","),
});

export const log = (id: string, line: string): ShopRecord => ({
  system: "logs",
  id,
  kind: "line",
  title: `Line ${id.replace(/^LOG-/, "")}`,
  body: line,
});
