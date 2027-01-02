// A run does not give up on a quiet owner in the tick that starts new work:
// the attempt it would end has a question or a nested run still to be written.
// Found by advance-run-nested-property.test.ts, seed 527.
import { describe, expect, it } from "vitest";
import {
  attemptsOf,
  done,
  edge,
  endStep,
  run,
  started,
  step,
  taskOf,
  type World,
} from "./support/engine-run.ts";
import { finish, nestedWorld, simple, sub, tick } from "./support/nested.ts";

/** `p`, then the owner's step `o` beside `t` and the person's question `h`. */
const graph = {
  start: "p",
  nodes: [
    step("p"),
    step("o", { agent: "$owner" }),
    step("t"),
    { id: "h", kind: "human", instructions: "Right?", outcomes: ["done"] },
    endStep("done"),
  ],
  edges: [
    edge("p", "o"),
    edge("p", "t"),
    edge("t", "h"),
    edge("h", "done"),
    edge("o", "done"),
  ],
};

const reminded = (w: World) => attemptsOf(w, "o")[0]?.ownerReminded;

describe("giving up on a quiet owner", () => {
  // Seed 4711: the money of `q` is all with the nested run, which waits.
  it("ends a run whose other step waits for money that a silent owner holds", async () => {
    const { w, top } = await nestedWorld(
      simple({ agent: "$owner" }),
      {},
      {
        start: "p",
        nodes: [
          step("p"),
          sub("n", "SHAPE", { budget_usd: 1 }),
          step("q", { budget_usd: 1 }),
          endStep("done"),
        ],
        edges: [
          edge("p", "n"),
          edge("p", "q"),
          edge("n", "done"),
          edge("q", "done"),
        ],
        limits: { budget_usd: 1 },
      },
    );
    await tick(w);
    finish(w, top, "p");
    w.ownerThreads.states.delete("th1");

    await tick(w, 4);

    expect(w.logged).toEqual([]);
    expect(w.runs.get(top)).toMatchObject({
      status: "ended",
      result: "stopped",
    });
  });

  it("waits when the same tick asks a person", async () => {
    const w = await started(graph);
    // The owner's task has a caller, so a step that asks waits for the owner.
    w.ownerTasks.put({ requesters: ["writer"] });
    await tick(w);
    done(w, "p");
    await tick(w);
    const asks = { state: "input-required", question: "Which?" } as const;
    w.nodeTasks.set(taskOf(w, "t"), asks);
    await tick(w, 2);
    expect(reminded(w)).toBe(true);
    w.nodeTasks.set(taskOf(w, "t"), { state: "working" });
    done(w, "t");

    await tick(w);

    expect(w.logged).toEqual([]);
    expect(run(w).status).toBe("open");
    expect(w.questions.open()).toHaveLength(1);
    expect(attemptsOf(w, "h")).toMatchObject([{ state: "running" }]);
  });
});
