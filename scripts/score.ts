// Scores the agent on made-up people, each in a fresh shop.
//   npm run score                 the real model (needs AI_GATEWAY_API_KEY)
//   npm run score -- --stand-in   the scripted stand-in, free
//   npm run score -- --script     a plain search-and-delete script, for comparison
//   npm run score -- --unseen     the people the agent was not built with
//   npm run score -- --only kavya --verbose
import { gatewayModel } from "../src/agent/model.ts";
import { standInModel } from "../src/agent/stand-in.ts";
import { PEOPLE } from "../src/answer-key/people.ts";
import { UNSEEN } from "../src/answer-key/unseen.ts";
import { openPglite } from "../src/db.ts";
import { runPerson, runPersonWithScript } from "../src/harness.ts";

const flag = (name: string) => process.argv.includes(`--${name}`);
const value = (name: string) => (flag(name) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : undefined);
const only = value("only");
const model = flag("stand-in") ? async () => standInModel() : gatewayModel;

const db = await openPglite();
let hidden = 0;
let right = 0;
let harmed = 0;
for (const [n, person] of (flag("unseen") ? UNSEEN : PEOPLE).entries()) {
  if (only && person.id !== only) continue;
  const out = flag("script") ? await runPersonWithScript(db, person, n + 1) : await runPerson(db, person, n + 1, model);
  const s = out.score;
  hidden += s.hidden;
  right += s.right;
  harmed += s.harmed.length;
  console.log(`${s.right === s.hidden && s.harmed.length === 0 ? "ok  " : "    "} ${person.id.padEnd(14)} ${s.right}/${s.hidden} right, ${s.harmed.length} harmed, ${out.seconds.toFixed(1)} s, ${out.status}${out.error ? `: ${out.error}` : ""}`);
  for (const l of s.lines) if (!l.ok || flag("verbose")) console.log(`       ${l.ok ? "+" : "-"} ${l.key}: wanted ${l.want}, got ${l.got}`);
  if (flag("verbose")) for (const i of out.plan) console.log(`       ${i.action.padEnd(6)} ${i.id.padEnd(10)} ${i.why}`);
}
console.log(`\n${right} of ${hidden} records handled as they should be. ${harmed} of somebody else's records harmed.`);
await db.close();
