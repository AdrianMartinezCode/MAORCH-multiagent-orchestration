// The last turns of the owner stop the whole tree at once, with one report.
import { describe, expect, it } from "vitest";
import { AdvanceRunCommand } from "../../../src/features/workflows/commands/advance-run/advance-run.command.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { startIn, toOwner } from "./support/engine-run.ts";
import {
  childOf,
  defined,
  outer,
  runs,
  simple,
  tick,
} from "./support/nested.ts";

/** Three runs, one in the other, and the owner with three turns left. */
async function threeLevels() {
  const w = runWorld();
  w.ownerThreads.states.set("th1", { quiet: false, openSubtasks: false });
  const bottom = defined(w, "bottom-flow", simple());
  const middle = defined(w, "middle-flow", outer(bottom));
  const top = await startIn(w, outer(middle));
  await tick(w, 3);
  const mid = childOf(w, top).id;
  const low = childOf(w, mid).id;
  w.ownerTasks.put({ turns: 27 });
  return { w, top, mid, low };
}

describe("the last turns of the owner", () => {
  it.each(["top", "mid", "low"] as const)(
    "stop the whole tree when the %s run is advanced alone",
    async (first) => {
      const levels = await threeLevels();
      const { w, top } = levels;
      await w.advance.execute(new AdvanceRunCommand(levels[first], false));
      expect(runs(w).map((r) => r.status)).toEqual([
        "ended",
        "canceled",
        "canceled",
      ]);
      expect(w.nodeTasks.canceled).toHaveLength(1);
      const told = toOwner(w);
      expect(told).toHaveLength(1);
      expect(told[0]?.body).toContain(top);
      expect(told[0]?.body).toContain("turns");
    },
  );
});
