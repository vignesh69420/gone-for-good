// A scripted stand-in for the model, so the tests and `npm run try` work with no key and no cost.
// It follows a few fixed rules and is a worse reader than a real model. No score we publish uses it.
import type { JsonObject, Message, ModelProvider, ModelRequest, ModelResponse } from "@future-agi/omega-core";
import { MODEL_ID } from "./model.ts";
import { filedUnder, type Kind } from "./identifiers.ts";
import { fold, hasPhone, hasWords } from "../shop/text.ts";
import { isSystem, type ShopRecord } from "../shop/systems.ts";

const textOf = (m: Message) => (typeof m.content === "string" ? m.content : m.content.map((p) => ("text" in p ? String(p.text) : JSON.stringify(p))).join("\n"));

function recordsIn(text: string): ShopRecord[] {
  const plain = text.includes('\\"') ? text.replaceAll("\\n", "\n").replaceAll('\\"', '"').replaceAll("\\\\", "\\") : text;
  return [...plain.matchAll(/<record id="([^"]+)" system="([^"]+)" kind="([^"]+)">\n([\s\S]*?)\n<\/record>/g)].flatMap((m) =>
    isSystem(m[2] as string) ? [{ id: m[1], system: m[2], kind: m[3], title: "", body: m[4] } as ShopRecord] : [],
  );
}

export function standInModel(options: { delayMs?: number } = {}): ModelProvider {
  let calls = 0;
  const call = (name: string, args: JsonObject): ModelResponse => ({ content: "", toolCalls: [{ id: `call_${++calls}`, name, arguments: args }] });
  return {
    id: MODEL_ID,
    supports: ["text"],
    billing: "free",
    async generate(request: ModelRequest): Promise<ModelResponse> {
      if (options.delayMs) await new Promise((r) => setTimeout(r, options.delayMs));
      const input = request.messages.filter((m) => m.role === "user").map(textOf).join("\n");
      const turns = request.messages.filter((m) => m.role === "assistant" && m.toolCalls?.length);
      const toolTexts = request.messages.filter((m) => m.role === "tool").map(textOf);
      const known = [...input.matchAll(/^- (\w+): (.+)$/gm)].map((m) => ({ kind: m[1] as Kind, value: (m[2] as string).trim() }));
      const first = (known.find((i) => i.kind === "name")?.value ?? "").split(/\s+/)[0] ?? "";
      const secondReader = input.includes("\nIn doubt:\n");

      if (!secondReader && turns.length === 0) return call("search", { texts: [first.slice(0, 3)] });
      const shown = recordsIn(secondReader ? (input.split("\nIn doubt:\n")[1] as string) : input);
      if (!secondReader && turns.length === 1) {
        const ids = [...(toolTexts[0] ?? "").matchAll(/"id":\s*"([^"]+)"/g)].map((m) => m[1] as string).filter((id) => !shown.some((r) => r.id === id));
        if (ids.length > 0) return call("read", { ids: ids.slice(0, 8) });
      }
      const records = [...shown, ...toolTexts.flatMap(recordsIn)];
      const names = known.filter((i) => i.kind === "name" || i.kind === "nickname").map((i) => i.value);
      const findings = records.map((r) => {
        const filed = filedUnder(r);
        const full = names.find((n) => r.body.includes(n));
        const strong = known.find((i) => (i.kind === "phone" ? hasPhone(r.body, i.value) : ["email", "order", "customer_id"].includes(i.kind) && r.body.includes(i.value)));
        const sameName = !filed || names.some((n) => fold(n) === fold(filed)) || hasWords(filed, (names[0] ?? "").split(" ").at(-1) ?? "");
        const quote = full ?? (strong && r.body.includes(strong.value) ? strong.value : r.body.slice(0, 24).split("\n")[0]) ?? "";
        const base = { id: r.id, quotes: [quote], remove: [] as string[] };
        if (strong && sameName) return { ...base, verdict: "about", why: `It carries the customer's ${strong.kind}.` };
        if (full && filed && !sameName) return { ...base, verdict: "mentions", why: `It is filed under ${filed} and names the customer.`, remove: [full] };
        if (full && !filed && !strong) return { ...base, verdict: "mentions", why: "Somebody else names the customer.", remove: [full] };
        if (full) return { ...base, verdict: "unsure", why: "Same name, and nothing else ties it to them. Is it theirs?" };
        if (strong) return { ...base, verdict: "not_them", why: `The ${strong.kind} matches, but it is filed under ${filed}.` };
        return { ...base, verdict: "not_them", why: "Nothing ties it to the customer." };
      });
      return call("report", { records: findings, new_identifiers: [] });
    },
  };
}
