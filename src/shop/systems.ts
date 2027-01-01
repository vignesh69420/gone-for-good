// The sample shop, Tamarind Lane, sells homeware. Everything in it is made up.
// Its five systems each keep text in their own format, the way a real shop's would.

export const SYSTEMS = ["orders", "chats", "mail", "deliveries", "logs"] as const;
export type SystemId = (typeof SYSTEMS)[number];

export const SYSTEM_INFO: Record<SystemId, { name: string; holds: string }> = {
  orders: { name: "Orders", holds: "customer cards, orders and tax invoices, as JSON" },
  chats: { name: "Support chats", holds: "chat transcripts between shoppers and the support team" },
  mail: { name: "Shared mailbox", holds: "emails to and from hello@tamarindlane.example" },
  deliveries: { name: "Delivery sheet", holds: "the courier's spreadsheet, one row per parcel" },
  logs: { name: "App logs", holds: "lines written by the website and the payment service" },
};

export type ShopRecord = {
  system: SystemId;
  id: string;
  kind: string;
  title: string;
  body: string;
};

/** What the answer key says about a hidden record. The agent's code never sees this. */
export type Truth =
  | { relation: "about" }
  | { relation: "mention"; words: string[] }
  | { relation: "tax" }
  | { relation: "ask" };

export type HiddenRecord = ShopRecord & { truth: Truth };

export function isSystem(value: string): value is SystemId {
  return (SYSTEMS as readonly string[]).includes(value);
}
