// `revise-run` on real SQLite with the core's own use cases: the new graph, its
// budget and its revision are stored, and a revision stored in between is kept.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GitWorkspaceGateway } from "../../../src/adapters/out/git/git-workspace.gateway.ts";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { systemIds } from "../../../src/adapters/out/system/ids.ts";
import { CreateTaskCommand } from "../../../src/core/task/commands/create-task/create-task.command.ts";
import { StartTaskRunCommand } from "../../../src/core/task/commands/start-task-run/start-task-run.command.ts";
import { ReviseRunCommand } from "../../../src/features/workflows/commands/revise-run/revise-run.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import { systemClock } from "../../clock.ts";
import { Harness } from "../../harness.ts";
import { prolog } from "../../prolog.ts";
import { fsProject } from "../../support/agents.ts";
import { withTasks } from "../../support/tasks.ts";
import { edge, endStep } from "./support/engine-run.ts";
import { content } from "./support/shape-use-cases.ts";

let h: Harness;

beforeEach(() => {
  h = new Harness();
  for (const id of ["builder", "reviewer"]) {
    const dir = join(h.root, "agents", id);
    mkdirSync(dir, { recursive: true });
    const front = `model: ${id}-model\naccepts_tasks_from: ["*"]`;
    writeFileSync(
      join(dir, "agent.md"),
      `---\n${front}\n---\nYou are ${id}.\n`,
    );
  }
});
afterEach(() => {
  h.cleanup();
});

const work = (id: string) => ({
  id,
  kind: "agent",
  agent: "reviewer",
  instructions: "Do it",
  outcomes: ["done"],
});

/** The steps `ids`, one after the other. */
const chain = (...ids: string[]) => ({
  start: ids[0],
  nodes: [...ids.map(work), endStep("done")],
  edges: ids.map((id, i) => edge(id, ids[i + 1] ?? "done")),
});

describe("revise-run on SQLite", () => {
  it("stores the graph and the budget, and keeps them beside a later one", async () => {
    const agentsDir = join(h.root, "agents");
    const s = withTasks({
      ...prolog(agentsDir),
      store: h.store,
      events: new EventBus(),
      project: fsProject(agentsDir, [], join(h.root, "memory")),
      workspace: new GitWorkspaceGateway(),
      clock: systemClock,
      ids: systemIds,
    });
    const { id: task } = await s.tasks.createTask.execute(
      new CreateTaskCommand("human", "builder", "Run it"),
    );
    const message = h.store.claimNext();
    if (!message) throw new Error("nothing is queued");
    s.tasks.startTaskRun.execute(new StartTaskRunCommand(message));
    const by = { agent: "builder", task, project: null };
    const started = await s.features.runs.start.execute(
      new StartRunCommand(
        by,
        { kind: "drawn", content: content(chain("a")) },
        {},
        1,
      ),
    );
    if (started.kind !== "started") throw new Error(JSON.stringify(started));
    const { id } = started.run;
    const revise = (change: Record<string, unknown>) =>
      s.features.runs.revise.execute(
        new ReviseRunCommand(by, id, { reason: "more", ...change }),
      );

    // Both are prepared on the first revision; neither may undo the other.
    const answers = await Promise.all([
      revise({ graph: chain("a", "b") }),
      revise({ budgetUsd: 2 }),
    ]);

    expect(answers.map((a) => a.kind)).toEqual(["revised", "revised"]);
    const stored = h.store.workflowRuns.get(id);
    expect(stored?.budgetUsd).toBe(2);
    expect(stored?.state.revision).toBe(2);
    expect(stored?.state.graph.nodes.map((n) => n.id)).toContain("b");
    expect(h.store.workflowRuns.graphs(id).map((g) => g.revision)).toEqual([
      0, 1, 2,
    ]);
  });
});
