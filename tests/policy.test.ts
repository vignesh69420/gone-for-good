import { expect, it } from "vitest";
import type { Finding } from "../src/agent/find.ts";
import { fromRecord, fromRequest, merge } from "../src/agent/identifiers.ts";
import { PEOPLE } from "../src/answer-key/people.ts";
import { planKey, wordsToTake } from "../src/policy.ts";

// The model once took a family's phone number off the mother's parcel because it was "the daughter's number".
it("leaves a shared phone number on the other person's record, and still takes a name out", () => {
  const person = PEOPLE.find((p) => p.id === "family-phone");
  if (!person) throw new Error("no such person");
  const records = person.hidden.map((h) => h.record);
  const verdicts = new Map<string, Finding["verdict"]>(person.hidden.map((h) => [planKey(h.record), h.relation === "about" ? "about" : "not_them"]));
  const own = records.filter((r) => verdicts.get(planKey(r)) === "about");
  const known = merge(fromRequest(person.request), own.flatMap(fromRecord));
  const take = (words: string[]) => wordsToTake(words, known, records, (key) => verdicts.get(key));
  expect(take(["+91 55667 20418"])).toEqual([]);
  expect(take(["88 Canal Street, Kochi 682001"])).toEqual([]);
  expect(take(["Ishita"])).toEqual(["Ishita"]);
  expect(take(["Ishita Banerjee, +91 55667 20418"])).toEqual(["Ishita Banerjee, +91 55667 20418"]);
  expect(take(["ishita.b@post.example"])).toEqual(["ishita.b@post.example"]);
});
