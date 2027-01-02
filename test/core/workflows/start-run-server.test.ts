// The server starts a `system` shape in a task that it made for the agent that
// owns the run: no approval and no powers of a starter, every other check.
import { describe, expect, it } from "vitest";
import {
  ServerStartRunCommand,
  StartRunCommand,
} from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import type { Shape } from "../../../src/features/workflows/domain/model/shape.ts";
import { statusLines } from "../../../src/features/workflows/domain/model/run-status.ts";
import { GetRunQuery } from "../../../src/features/workflows/queries/get-run/get-run.query.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { edge, endStep, step, type World } from "./support/engine-run.ts";
import { defined } from "./support/nested.ts";

const mine = (extra: Record<string, unknown> = {}) => ({
  start: "a",
  nodes: [step("a", { agent: "$owner", ...extra }), endStep("done")],
  edges: [edge("a", "done")],
  limits: { budget_usd: 3 },
});

/** Stores `sys-flow` as a default that the server starts, changed by `extra`. */
function system(
  w: World,
  graph: Record<string, unknown> = mine(),
  extra: Partial<Shape> = { system: true },
): void {
  const held = w.shapes.get(defined(w, "sys-flow", graph)) as Shape;
  const { topTask: _, ...shape } = held;
  w.shapes.add({
    ...shape,
    id: "sys",
    lifetime: "persistent",
    scope: "global",
    origin: { kind: "maorch", id: "maorch" },
    ...extra,
  } as Shape);
}

const start = (w: World, task = "t1", agent = "builder") =>
  w.start.execute(
    new ServerStartRunCommand({ agent, task }, "sys-flow", {}),
  );

const said = (answer: ReturnType<typeof start>) => JSON.stringify(answer);

describe("a run that the server starts", () => {
  it("runs the system shape, recorded as started by the server", () => {
    const w = runWorld();
    system(w);
    w.special.add("builder");

    const answer = start(w);

    if (answer.kind !== "started") throw new Error(said(answer));
    const { run } = answer;
    expect(run).toMatchObject({ ownerAgent: "builder", ownerTask: "t1" });
    expect(w.runs.graphs(run.id)[0]).toMatchObject({ by: "server" });
    const record = w.getRun.execute(new GetRunQuery(run.id, "human"));
    expect(record.startedBy).toBe("server");
    expect(
      statusLines(record, [], { agent: "builder", task: "t1" }),
    ).toContain("Started by the server.");
  });

  it("needs no approval above the limit", () => {
    const w = runWorld();
    w.ownerTasks.put({ leftUsd: 50 });
    system(w, { ...mine(), limits: { budget_usd: 40 } });

    expect(start(w).kind).toBe("started");
  });

  it("has at most the money of the task", () => {
    const w = runWorld();
    w.ownerTasks.put({ leftUsd: 0 });
    system(w);

    expect(said(start(w))).toContain("Nothing is left of the budget");
  });

  it("refuses a shape that is not marked system", () => {
    const w = runWorld();
    system(w, mine(), {});

    expect(said(start(w))).toContain("not a shape that the server starts");
    expect(w.runs.ofOwnerTask("t1")).toEqual([]);
  });

  it("refuses an archived shape", () => {
    const w = runWorld();
    system(w, mine(), { system: true, status: "archived" });

    expect(start(w).kind).toBe("refused");
  });

  it.each([
    ["another agent's", { agent: "writer" }],
    ["a subtask", { topTask: "t0" }],
    ["asked by another", { requesters: ["external:cli"] }],
    ["that had turns", { turns: 2 }],
    ["over", { state: "completed" as const }],
  ])("refuses a task that is %s", (_, extra) => {
    const w = runWorld();
    w.ownerTasks.put(extra);
    system(w);

    expect(start(w).kind).toBe("refused");
    expect(w.runs.ofOwnerTask("t1")).toEqual([]);
  });

  it("refuses a task that already has a run", () => {
    const w = runWorld();
    system(w);
    start(w);

    expect(said(start(w))).toContain("already has a run");
  });

  it("refuses parameters the shape does not take", () => {
    const w = runWorld();
    system(w);

    const answer = w.start.execute(
      new ServerStartRunCommand({ agent: "builder", task: "t1" }, "sys-flow", {
        nope: "x",
      }),
    );

    expect(answer.kind).toBe("refused");
  });

  it("refuses a step of another agent, whom it cannot ask the gate about", () => {
    const w = runWorld();
    system(w, mine({ agent: "reviewer" }));

    expect(said(start(w))).toContain("only steps of its owner");
  });

  it("is not what an agent's start reaches", async () => {
    const w = runWorld();
    system(w);
    w.special.add("builder");

    const answer = await w.start.execute(
      new StartRunCommand(
        { agent: "builder", task: "t1", project: "p1" },
        { kind: "shape", ref: "global:sys-flow" },
      ),
    );

    if (answer.kind !== "started") throw new Error(JSON.stringify(answer));
    const record = w.getRun.execute(new GetRunQuery(answer.run.id, "human"));
    expect(record.startedBy).toBeUndefined();
  });
});
