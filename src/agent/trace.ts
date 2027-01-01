// Sends each reader's trace to Future AGI with the personal data masked first. The traces keep the
// reasoning readable: the same person always gets the same stand-in name, such as ‹name 3›.
import { FutureAgiTraceSink, InMemoryTraceSink, resolveFutureAgiTracingConfig, type TraceSink } from "@future-agi/omega-core";
import type { Db } from "../db.ts";
import { allRecords } from "../shop/store.ts";
import { fold, numberRuns, phoneCore } from "../shop/text.ts";
import { filedUnder, fromRecord, type Identifier } from "./identifiers.ts";
import { joinRun } from "./story.ts";

// Omega would also send its own copy, with no content. One trace is enough, and this file sends it.
process.env.OMEGA_FI_TRACING ??= "off";

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const NUMBER = /(?<![\p{L}\p{N}-])\+?\d(?:[\s().-]{0,2}\d){8,13}(?![\p{L}\p{N}])/gu;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces everyone's names, numbers and addresses, not only the customer's. */
export class Mask {
  private readonly tokens = new Map<string, string>();
  private readonly counts = new Map<string, number>();
  private words: [RegExp, string][] = [];

  add(kind: string, value: string | undefined) {
    const clean = value?.trim() ?? "";
    if (clean.length < 3) return;
    const token = this.token(kind, fold(clean));
    if (this.words.some(([, t]) => t === token)) return;
    // Traces hold JSON inside JSON, where a new line is the two characters \\n. A name may follow that n.
    this.words.push([new RegExp(`(?:(?<![\\p{L}\\p{N}])|(?<=\\\\[nrt]))${escape(clean)}(?![\\p{L}\\p{N}])`, "giu"), token]);
    this.words.sort((a, b) => b[0].source.length - a[0].source.length);
  }

  learn(identifiers: Identifier[]) {
    for (const i of identifiers) if (!["order", "customer_id"].includes(i.kind)) this.addPerson(i.kind, i.value);
  }

  addPerson(kind: string, value: string) {
    this.add(kind, value);
    // A first name alone also points at the person.
    if (kind === "name") for (const part of value.split(/\s+/)) if (part.length >= 3) this.add("name part", part);
  }

  apply(text: string): string {
    let out = text.replace(EMAIL, (m) => (m.endsWith("tamarindlane.example") ? m : this.token("email", m.toLowerCase())));
    out = out.replace(NUMBER, (m) => (numberRuns(m).some((r) => r.length >= 10 && r.length <= 14) ? this.token("phone", phoneCore(m)) : m));
    for (const [pattern, token] of this.words) out = out.replace(pattern, token);
    return out;
  }

  private token(kind: string, key: string): string {
    const full = `${kind}:${key}`;
    let token = this.tokens.get(full);
    if (!token) {
      const n = (this.counts.get(kind) ?? 0) + 1;
      this.counts.set(kind, n);
      token = `‹${kind} ${n}›`;
      this.tokens.set(full, token);
    }
    return token;
  }
}

/**
 * Knows everyone on file in a shop before the first trace leaves it: customers, recipients, senders
 * and the people who speak in chats. A stranger named only in the middle of a text is not on file,
 * so code can't know that word is a name. That is this mask's limit.
 */
export async function maskFor(db: Db, shopId: string, known: Identifier[]): Promise<Mask> {
  const mask = new Mask();
  mask.learn(known);
  for (const record of await allRecords(db, shopId)) {
    const name = filedUnder(record);
    if (name) mask.addPerson("name", name);
    if (record.kind === "customer") mask.learn(fromRecord(record));
    if (record.kind === "chat") {
      mask.add("handle", record.body.match(/visitor "([^"]+)"/)?.[1]);
      for (const line of record.body.matchAll(/^([^:\n]{3,30}): /gm)) if (!/visitor|Tamarind Lane/.test(line[1] as string)) mask.addPerson("name", line[1] as string);
    }
  }
  return mask;
}

/** Masks every text in an export body. Trace and span ids and timings are left as they are. */
export function maskBody(body: string, mask: Mask): string {
  const walk = (value: unknown, key = ""): unknown => {
    if (typeof value === "string") return /(?:id|Id|Nano|service\.|telemetry)/.test(key) && !/\s/.test(value) ? value : mask.apply(value);
    if (Array.isArray(value)) return value.map((v) => walk(v));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    return value;
  };
  return JSON.stringify(walk(JSON.parse(body)));
}

/** What the trace service said to the batches it was sent. */
export type Sent = { batches: number; accepted: number; status: number };
export type Tracing = { sink: TraceSink; finish: () => Promise<Sent> };

/** Undefined when the two Future AGI keys are not set. */
export function futureAgi(mask: Mask, runId: string, env: Record<string, string | undefined> = process.env, send: typeof fetch = fetch): Tracing | undefined {
  const config = resolveFutureAgiTracingConfig({ ...env, OMEGA_FI_TRACING: "on" });
  if (!config) return undefined;
  const sent: Sent = { batches: 0, accepted: 0, status: 0 };
  const sink = new FutureAgiTraceSink({
    apiKey: config.apiKey,
    secretKey: config.secretKey,
    url: config.url,
    projectName: env.FI_PROJECT_NAME || "gone-for-good",
    captureContent: true,
    flushIntervalMs: 1_000,
    fetch: async (url, init) => {
      sent.batches += 1;
      const response = await send(url, { ...init, ...(typeof init?.body === "string" ? { body: joinRun(maskBody(init.body, mask), runId) } : {}) });
      sent.status = response.status;
      if (response.ok) sent.accepted += 1;
      return response;
    },
  });
  return {
    sink,
    finish: async () => {
      await sink.flush().catch(() => {});
      sink.close();
      return sent;
    },
  };
}

export const quietSink = (): TraceSink => new InMemoryTraceSink();
