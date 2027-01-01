import type { JsonObject, ModelProvider, ModelRequest } from "@future-agi/omega-core";
import { expect, test } from "vitest";
import { findIn } from "../src/agent/find.ts";
import { addRecords } from "../src/shop/store.ts";
import { openPglite } from "../src/db.ts";

test("a reader that keeps searching runs out of searches and has to report", async () => {
  const db = await openPglite();
  await db.q("insert into shops (id, seed, expires_at) values ('s', 1, now() + interval '1 hour')");
  await addRecords(db, "s", [{ system: "mail", id: "M-1", kind: "email", title: "Hello", body: "From: someone else" }]);
  const searched: string[] = [];
  const answers: string[] = [];
  let turn = 0;
  const restless: ModelProvider = {
    id: "reader",
    supports: ["text"],
    async generate(request: ModelRequest) {
      answers.push(...request.messages.filter((m) => m.role === "tool").map((m) => JSON.stringify(m.content)));
      turn += 1;
      const texts = turn === 1 ? ["Kav", "kav", "9", "Kavi", "K Raman", "Kaviya", "Kavs", "Raaman"] : Array.from({ length: 8 }, (_, n) => `guess ${turn} ${n}`);
      const args: JsonObject = turn <= 4 ? { texts } : { records: [], new_identifiers: [] };
      return { content: "", toolCalls: [{ id: `c${turn}`, name: turn <= 4 ? "search" : "report", arguments: args }] };
    },
  };
  const report = await findIn({ db, shopId: "s", model: restless, onSearch: (_, texts) => searched.push(...texts) }, "mail", { letter: "Delete my data.", known: [{ kind: "name", value: "Kavya Raman", from: "request" }], candidates: [], round: 1 });
  expect(searched).toHaveLength(16);
  expect(searched.filter((t) => t.toLowerCase() === "kav")).toHaveLength(1);
  expect(searched).not.toContain("9");
  expect(report.cost.searches).toBe(16);
  expect(answers.join(" ")).toContain("No searches left");
  await db.close();
});
