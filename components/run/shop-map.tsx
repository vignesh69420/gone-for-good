"use client";

import { SYSTEM_INFO, SYSTEMS, type SystemId } from "@/src/shop/systems";
import type { View } from "@/src/demo";
import { beingRead, STATE_LABEL, tileStates, type TileState } from "./states";

const LEGEND: TileState[] = ["idle", "about", "mention", "unsure", "keep", "left", "edited", "erased"];

export function ShopMap({ run, hidden, onOpen }: { run: View; hidden: Set<string>; onOpen: (system: SystemId, id: string) => void }) {
  const states = tileStates(run);
  const reading = beingRead(run);
  return (
    <section aria-label="The shop’s records" className="rounded-xl border bg-card">
      <div className="divide-y">
        {SYSTEMS.map((system) => {
          const tiles = run.tiles.filter((t) => t.system === system);
          const left = tiles.filter((t) => t.now !== "erased").length;
          return (
            <div key={system} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-[9rem_1fr] sm:p-5">
              <div>
                <h3 className="text-sm font-medium">{SYSTEM_INFO[system].name}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{reading.has(system) ? "Reading…" : `${left} records`}</p>
              </div>
              <div className="flex flex-wrap content-start gap-1.5">
                {tiles.map((tile, n) => {
                  const key = `${system}/${tile.id}`;
                  const state = states.get(key) ?? "idle";
                  return (
                    <button
                      key={key}
                      type="button"
                      className="tile"
                      data-state={state}
                      data-reading={reading.has(system) && state === "idle" ? "" : undefined}
                      data-hidden={hidden.has(key) ? "" : undefined}
                      style={{ "--n": n % 20 } as React.CSSProperties}
                      title={`${tile.id}: ${STATE_LABEL[state]}`}
                      aria-label={`${tile.id}: ${STATE_LABEL[state]}`}
                      onClick={() => onOpen(system, tile.id)}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
        {LEGEND.map((state) => (
          <li key={state} className="flex items-center gap-1.5"><span aria-hidden className="tile" data-state={state} /> {STATE_LABEL[state]}</li>
        ))}
        {hidden.size > 0 && <li className="flex items-center gap-2"><span aria-hidden className="tile" data-hidden="" /> You hid it here</li>}
      </ul>
    </section>
  );
}
