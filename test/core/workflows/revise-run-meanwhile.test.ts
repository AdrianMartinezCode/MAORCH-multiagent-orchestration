// A revision that somebody else stores while `revise-run` is between its read
// and its write.
import { describe, expect, it } from "vitest";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import type { RunRevision } from "../../../src/features/workflows/domain/model/run-request.ts";
import {
  advance,
  edge,
  endStep,
  run,
  started,
  step,
  type World,
} from "./support/engine-run.ts";

const owner = { agent: "builder", task: "t1", project: "p1" };

const revise = (w: World, change: Partial<RunRevision>) =>
  w.revise.execute(
    new ReviseRunCommand(owner, run(w).id, { reason: "more", ...change }),
  );

/** `a`, then `b`. */
const longer = () => ({
  start: "a",
  nodes: [step("a"), step("b", { agent: "writer" }), endStep("done")],
  edges: [edge("a", "b"), edge("b", "done")],
});

/** Runs `meanwhile` while the gate is asked, at most `times` times. */
function whileAsked(w: World, times: number, meanwhile: () => Promise<void>) {
  const check = w.nodeTasks.check.bind(w.nodeTasks);
  const asked: string[] = [];
  let busy = false;
  w.nodeTasks.check = async (ask) => {
    if (!busy) {
      asked.push(ask.to);
      if (asked.length <= times) {
        busy = true;
        await meanwhile();
        busy = false;
      }
    }
    return check(ask);
  };
  return asked;
}

const nodesOf = (w: World) => run(w).state.graph.nodes.map((n) => n.id);

describe("revise-run beside another revision", () => {
  it("does not put the old graph back when it gives only a budget", async () => {
    // What the other one stores, made in a world of its own.
    const other = await started();
    await advance(other);
    await revise(other, { graph: longer() });

    const w = await started();
    await advance(w);
    const budgeted = revise(w, { budgetUsd: 4 });
    // It has read the run and not written yet: another process stores a graph.
    const now = run(w);
    w.runs.save({ ...now, state: run(other).state });
    const stored = other.runs.graphs(run(other).id)[1];
    if (!stored) throw new Error("the other one stored no graph");
    w.runs.addGraph({ ...stored, runId: now.id });

    expect(await budgeted).toMatchObject({ kind: "revised" });
    expect(nodesOf(w)).toContain("b");
    expect(run(w).budgetUsd).toBe(4);
    expect(run(w).state.revision).toBe(2);
  });

  it("asks the gate again about the run as it is now", async () => {
    const w = await started();
    await advance(w);
    const asked = whileAsked(w, 1, async () => {
      await revise(w, { budgetUsd: 4 });
    });

    const answer = await revise(w, { graph: longer() });

    expect(answer).toMatchObject({ kind: "revised" });
    expect(asked).toEqual(["writer", "writer"]);
    expect(run(w).state.revision).toBe(2);
    expect(run(w).budgetUsd).toBe(4);
    expect(nodesOf(w)).toContain("b");
  });

  it("refuses when the run changes each time", async () => {
    const w = await started();
    await advance(w);
    let usd = 2;
    const asked = whileAsked(w, 100, async () => {
      usd += 0.5;
      await revise(w, { budgetUsd: usd });
    });

    const answer = await revise(w, { graph: longer() });

    expect(answer).toMatchObject({ kind: "refused" });
    expect(JSON.stringify(answer)).toContain("changed meanwhile");
    // The call that shows a run, as the other messages name it.
    expect(JSON.stringify(answer)).toContain(
      `with \`workflow\` (\`action: \\"status\\"\`, \`run: \\"${run(w).id}\\"\`)`,
    );
    expect(asked).toHaveLength(3);
    expect(run(w).state.revision).toBe(3);
    expect(nodesOf(w)).not.toContain("b");
  });
});
