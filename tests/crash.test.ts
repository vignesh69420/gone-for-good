import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { approve, getRun, startRun, work } from "../src/agent/run.ts";
import { standInModel } from "../src/agent/stand-in.ts";
import { PEOPLE } from "../src/answer-key/people.ts";
import { openPglite } from "../src/db.ts";
import { background } from "../src/shop/generate.ts";
import { addRecords, allRecords } from "../src/shop/store.ts";

it("finishes after its process is killed in the middle of deleting, and does nothing twice", { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "gone-crash-"));
  const person = PEOPLE.find((p) => p.id === "staff-note")!;
  let db = await openPglite(dir);
  await addRecords(db, "s", [...background(5).records, ...person.hidden.map((h) => h.record)]);
  const id = await startRun(db, "s", person.request);
  await work(db, id, { model: async () => standInModel(), die: () => {} });
  await approve(db, id);
  await db.close();

  const child = spawn(process.execPath, ["scripts/worker.ts", id, "--stand-in"], { env: { ...process.env, GONE_DATA_DIR: dir, GONE_PACE_MS: "600" }, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 2_600));
  child.kill("SIGKILL");
  await new Promise((r) => child.on("exit", r));

  db = await openPglite(dir);
  const midway = await db.q("select 1 from ops where run_id = $1", [id]);
  const planned = (await getRun(db, id))!.state.plan.length;
  expect(midway.length).toBeLessThan(planned);
  expect((await getRun(db, id))!.status).toBe("erasing");

  // The dead worker's lease runs out after four seconds. Until then nobody else may touch the run.
  await new Promise((r) => setTimeout(r, 4_200));
  const again = () => work(db, id, { model: async () => standInModel(), die: () => {}, paceMs: 0 });
  expect(await again()).toBe(true);
  // The stand-in takes only her name out of the courier's mail. The final check sees her number still
  // standing there and sends the run back. The readers then call it somebody else's, so a person decides.
  const second = (await getRun(db, id))!;
  expect(second).toMatchObject({ status: "waiting", state: { again: 1 } });
  expect(second.state.plan.find((i) => i.id === "M-885")).toMatchObject({ action: "ask", look: 1 });
  await approve(db, id, { answers: { "mail/M-885": "leave" } });
  await again();
  const run = (await getRun(db, id))!;
  expect(run.status).toBe("done");
  expect(run.receipt!.sweep).toMatchObject({ clean: true, left: 0, notErased: [], others: { changed: [], missing: [] } });
  const ops = await db.q<{ record_id: string }>("select record_id from ops where run_id = $1", [id]);
  expect(ops.map((o) => o.record_id).sort()).toEqual([...new Set(ops.map((o) => o.record_id))].sort());
  const courier = (await allRecords(db, "s", "mail")).find((r) => r.id === "M-885")!;
  expect(courier.body).toContain("Anil Varma, 4 Mill Lane");
  expect(courier.body).not.toContain("Deepa");
  await db.close();
});
