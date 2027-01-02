// The owner at every level of a tree of runs: one step of its own at a time,
// one question, one reminder, and every message names the run it is about.
import { describe, expect, it } from "vitest";
import { DecideNodeCommand } from "../../../src/features/workflows/commands/decide-node/decide-node.command.ts";
import { FinishNodeCommand } from "../../../src/features/workflows/commands/finish-node/finish-node.command.ts";
import { runsHold } from "../../../src/features/workflows/domain/model/run-tree.ts";
import { edge, endStep, step, toOwner } from "./support/engine-run.ts";
import {
  attemptOf,
  childOf,
  finish,
  nestedWorld,
  simple,
  sub,
  taskIn,
  tick,
} from "./support/nested.ts";

const mine = (id: string) => step(id, { agent: "$owner" });
const ownStep = {
  nodes: [mine("a"), endStep("done")],
  edges: [edge("a", "done")],
};
const owner = { agent: "builder", task: "t1" };

/** The nested run beside a step of the owner in the outer one. */
const beside = {
  start: "s",
  nodes: [step("s"), sub("n", "SHAPE"), mine("x"), endStep("done")],
  edges: [edge("s", "n"), edge("s", "x"), edge("n", "done"), edge("x", "done")],
};

const briefs = (w: Parameters<typeof toOwner>[0]) =>
  toOwner(w).filter((m) => m.body.includes("has a step for you"));

describe("the steps of the owner in a tree", () => {
  it("runs one at a time over all levels", async () => {
    const { w, top } = await nestedWorld(ownStep, {}, beside);
    await tick(w);
    finish(w, top, "s");
    await tick(w, 3);
    expect(briefs(w)).toHaveLength(1);
    const child = childOf(w, top).id;
    const both = [attemptOf(w, top, "x"), attemptOf(w, child, "a")];
    expect(both.map((a) => a.state).sort()).toEqual(["running", "waiting"]);
    const waits = both.find((a) => a.state === "waiting");
    expect(waits?.reason).toMatch(/after your step `[ax]` of run `/);
    const running = both.find((a) => a.state === "running");
    w.finishNode.execute(
      new FinishNodeCommand(
        owner,
        "done",
        {},
        {
          run: running?.runId as string,
          node: running?.node as string,
        },
      ),
    );
    await tick(w, 2);
    expect(briefs(w)).toHaveLength(2);
  });

  it("names the nested run and the outer step in the brief", async () => {
    const { w, top } = await nestedWorld(ownStep);
    await tick(w, 2);
    const child = childOf(w, top).id;
    expect(briefs(w)[0]?.body).toContain(
      `Run \`${child}\`, nested in step \`n\` of run \`${top}\`, has a step for you: \`a\``,
    );
  });

  it("is finished in a nested run by its id", async () => {
    const { w, top } = await nestedWorld(ownStep);
    await tick(w, 2);
    const answer = w.finishNode.execute(
      new FinishNodeCommand(owner, "done", {}, { run: childOf(w, top).id }),
    );
    expect(answer).toEqual({ kind: "stored" });
    await tick(w, 3);
    expect(w.runs.get(top)).toMatchObject({ result: "success" });
  });
});

describe("a question to a person in a nested run", () => {
  it("names the run and the step of the outer one", async () => {
    const ask = {
      id: "h",
      kind: "human",
      instructions: "Go on?",
      outcomes: ["done"],
    };
    const { w, top } = await nestedWorld({
      start: "h",
      nodes: [ask, endStep("done")],
      edges: [edge("h", "done")],
    });
    await tick(w, 2);
    expect(JSON.stringify(w.questions.asked[0])).toContain(
      `It is in run \`${childOf(w, top).id}\`, nested in step \`n\` of run \`${top}\`.`,
    );
  });

  it("is the one open question of the task", async () => {
    const ask = (id: string) => ({
      id,
      kind: "human",
      instructions: "Go on?",
      outcomes: ["done"],
    });
    const { w, top } = await nestedWorld(
      {
        start: "h",
        nodes: [ask("h"), endStep("done")],
        edges: [edge("h", "done")],
      },
      {},
      {
        ...beside,
        nodes: [step("s"), sub("n", "SHAPE"), ask("x"), endStep("done")],
      },
    );
    await tick(w);
    finish(w, top, "s");
    await tick(w, 3);
    expect(w.questions.asked).toHaveLength(1);
  });
});

describe("what is held in a nested run", () => {
  async function held() {
    const world = await nestedWorld(simple({ retry: 0 }));
    const { w, top } = world;
    await tick(w, 2);
    const child = childOf(w, top).id;
    w.nodeTasks.set(taskIn(w, child), { state: "failed", error: "broke" });
    await tick(w);
    return { w, top, child };
  }

  it("is told with the nested run and the outer step", async () => {
    const { w, top, child } = await held();
    const body = toOwner(w).at(-1)?.body;
    expect(body).toContain(child);
    expect(body).toContain(top);
  });

  it("is decided there, and the outer step names that run", async () => {
    const { w, top, child } = await held();
    const outer = w.decide.execute(
      new DecideNodeCommand(owner, top, "n", { kind: "again" }),
    );
    expect(outer).toMatchObject({ kind: "refused" });
    const problem = outer.kind === "refused" ? outer.problems.join(" ") : "";
    expect(problem).toContain(`nested run \`${child}\``);
    expect(problem).not.toContain("yours to do");
    const inner = w.decide.execute(
      new DecideNodeCommand(owner, child, "a", { kind: "again" }),
    );
    expect(inner).toEqual({ kind: "decided" });
  });

  it("is reminded of once for the whole tree", async () => {
    const { w, top } = await held();
    const before = toOwner(w).length;
    w.ownerThreads.states.set("th1", { quiet: true, openSubtasks: false });
    await tick(w);
    expect(toOwner(w)).toHaveLength(before + 1);
    await tick(w, 4);
    const reminders = toOwner(w)
      .slice(before)
      .filter((m) => m.body.includes("waits for you"));
    expect(reminders.length).toBeLessThanOrEqual(1);
    expect(w.runs.get(top)?.status).not.toBe("open");
  });

  it("holds the owner's task while any level is open", async () => {
    const { w, top } = await held();
    expect(runsHold(w.runs.ofOwnerTask("t1"))).toContain(top);
    w.ownerThreads.states.set("th1", { quiet: true, openSubtasks: false });
    await tick(w, 5);
    expect(runsHold(w.runs.ofOwnerTask("t1"))).toBeUndefined();
  });
});
