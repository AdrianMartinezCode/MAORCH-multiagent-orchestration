// What the prompt of a turn says about workflow graphs, and to whom.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { prepareTurn } from "../../../src/adapters/out/headless/prepare-turn.ts";
import { workflowBlocks } from "../../../src/features/workflows/adapters/in/turn/prompt-block.ts";
import { enqueue } from "../../support/messages.ts";
import { content } from "./support/shape-use-cases.ts";
import { loopedRun } from "./support/status-run.ts";
import { turns } from "./support/workflow-turns.ts";

type World = ReturnType<typeof turns>;

function blocksOf(w: World) {
  return workflowBlocks({
    features: w.features,
    tasks: w.tasks,
    repositories: w.store,
    offers: w.toolOffers,
  });
}

function block(
  w: World,
  task: string,
  { agent = "planner", recommended = [] as string[] } = {},
) {
  const { folder, spec } = w.spec(agent);
  const workflows = recommended.map((name) => ({ name }) as never);
  return blocksOf(w)({
    spec: { ...spec, workflows },
    thread: `task:${task}`,
    memoryRoot: folder.memoryRoot,
  });
}

async function define(w: World, task: string, name: string) {
  const answer = await w.turn({ task }).call({
    action: "define",
    graph: content({ name, title: `Title of ${name}` }),
    persistent: true,
  });
  expect(answer).not.toContain("problem");
}

describe("the prompt block of workflow graphs", () => {
  it("says what a workflow is, under 1200 characters, with no run", () => {
    const w = turns();
    const { standing, now } = block(w, w.task());
    expect(standing).toMatch(/^## Workflow graphs\n/);
    expect(standing).toContain("`create_task`");
    expect(standing.length).toBeLessThan(1200);
    expect(standing).toContain("`help`");
    expect(now).toBe("");
  });

  it("lists at most 12 recommended shapes and counts the rest", async () => {
    const w = turns();
    const task = w.task();
    const names = Array.from({ length: 13 }, (_, i) => `shape-${10 + i}`);
    for (const name of [...names, "other-one"]) await define(w, task, name);
    const { standing } = block(w, task, {
      recommended: [...names, "never-defined"],
    });
    const lines = standing.split("\n").filter((l) => l.startsWith("- "));
    expect(lines).toHaveLength(12);
    expect(lines[0]).toBe("- `shape-10`: Title of shape-10. A change");
    expect(standing).toContain("`list` shows 2 more.");
    expect(standing).not.toContain("other-one");
  });

  it("puts the open runs in the part that changes, and repeats itself", async () => {
    const w = turns();
    const task = w.task();
    const before = block(w, task);
    await loopedRun(w, task);
    const after = block(w, task);

    expect(before.now).toBe("");
    expect(after.now).toMatch(/^## Open workflow runs\n/);
    expect(after.now).toContain(
      "`review-loop`: open; waits for you: `each` item 2",
    );
    expect(after.now).not.toContain("$");
    expect(block(w, task)).toEqual(after);
  });

  it("says nothing in the task of a step", async () => {
    const w = turns();
    const run = await loopedRun(w);
    const held = w.store.workflowRuns
      .attempts(run.run)
      .findLast((a) => a.state === "held");
    if (held?.by?.kind !== "task") throw new Error("no held task");
    expect(block(w, held.by.id, { agent: "builder" })).toEqual({
      standing: "",
      now: "",
    });
  });

  it("says nothing to an agent without the tool", () => {
    const w = turns(null);
    expect(block(w, w.task())).toEqual({ standing: "", now: "" });
  });

  it("reaches a headless turn: the prompt and the context of the message", async () => {
    const w = turns();
    const task = w.task();
    // A headless turn of a task works in a worktree of its repo.
    const repo = w.store.tasks.get(task)?.workspace as string;
    const git = (...args: string[]) =>
      execFileSync("git", [
        ...["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t"],
        ...args,
      ]);
    git("init");
    git("commit", "--allow-empty", "-m", "start");
    await loopedRun(w, task);
    const { folder } = w.spec("planner");
    const message = enqueue(w.store, {
      thread: `task:${task}`,
      from: "human",
      to: "planner",
      kind: "task",
      body: "go",
      hops: 0,
    });
    const { spec, context } = await prepareTurn(
      message,
      folder,
      w.store.tasks,
      `${repo}-worktrees`,
      undefined,
      blocksOf(w),
    );
    expect(spec.featureContext).toContain("## Workflow graphs");
    expect(spec.featureContext).not.toContain("## Open workflow runs");
    expect(context).toContain("## Open workflow runs");
  });
});
