import type { View } from "@/src/demo";

export type TileState = "idle" | "about" | "mention" | "unsure" | "keep" | "left" | "erased" | "edited";

export const STATE_LABEL: Record<TileState, string> = {
  idle: "Somebody else’s",
  about: "Theirs",
  mention: "Names them",
  unsure: "Ask a person",
  keep: "Kept for tax",
  left: "Checked, not theirs",
  erased: "Deleted",
  edited: "Words removed",
};

const FROM_VERDICT: Record<string, TileState> = { about: "about", mentions: "mention", unsure: "unsure", not_them: "left" };
const FROM_ACTION: Record<string, TileState> = { erase: "about", redact: "mention", ask: "unsure", keep: "keep", leave: "left" };

/** What each record looks like right now: the change made to it, else the plan, else the latest verdict. */
export function tileStates(run: View): Map<string, TileState> {
  const out = new Map<string, TileState>();
  for (const event of run.events) {
    const verdicts = event.data.verdicts as Record<string, string> | undefined;
    if (event.system && verdicts) for (const [id, verdict] of Object.entries(verdicts)) out.set(`${event.system}/${id}`, FROM_VERDICT[verdict] ?? "idle");
  }
  for (const item of run.plan) out.set(`${item.system}/${item.id}`, FROM_ACTION[item.action] ?? "idle");
  for (const tile of run.tiles) {
    const key = `${tile.system}/${tile.id}`;
    if (tile.now === "erased") out.set(key, "erased");
    else if (tile.now === "edited" && out.get(key) !== "keep") out.set(key, "edited");
  }
  return out;
}

/** Systems with a reader at work on them: started and not yet reported. */
export function beingRead(run: View): Set<string> {
  const open = new Set<string>();
  if (!run.working || run.status !== "finding") return open;
  for (const event of run.events) {
    if (!event.system) continue;
    if (event.kind === "reading") open.add(event.system);
    if (event.kind === "read") open.delete(event.system);
  }
  return open;
}
