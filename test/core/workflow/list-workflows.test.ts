import { describe, expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { ListWorkflowsQuery } from "../../../src/core/workflow/queries/list-workflows/list-workflows.query.ts";
import { ListWorkflowsUseCase } from "../../../src/core/workflow/queries/list-workflows/list-workflows.use-case.ts";
import {
  listWorkflowTasksOf,
  placesFake,
  recommending,
  shape,
  shapesFake,
  task,
} from "./fakes.ts";

/** `naming` are the listed workflow tasks; `others` are only reached as parents. */
const list = ({
  naming = [],
  others = [],
  shapes = shapesFake([shape("dev-change"), shape("loop")]),
  by = recommending(),
}: {
  naming?: Task[];
  others?: Task[];
  shapes?: ReturnType<typeof shapesFake>;
  by?: ReturnType<typeof recommending>;
} = {}) =>
  new ListWorkflowsUseCase(
    listWorkflowTasksOf(naming, others),
    by.listings,
    by.teams,
    placesFake(),
    shapes,
  ).execute(new ListWorkflowsQuery());

describe("ListWorkflowsUseCase", () => {
  it("lists every shape by name, with its owner, steps and runs", () => {
    const team = {
      owner: "team",
      ownerId: "dev",
      runs: 2,
      running: 1,
    } as const;
    const shapes = shapesFake([shape("b", ["x", "y"], team), shape("a")]);
    expect(list({ shapes })).toStrictEqual({
      workflows: [
        {
          name: "a",
          owner: "shared",
          description: "a shape",
          steps: 0,
          attachedBy: [],
          runs: 0,
          running: 0,
        },
        {
          name: "b",
          owner: "team",
          ownerId: "dev",
          description: "b shape",
          steps: 2,
          attachedBy: [],
          runs: 2,
          running: 1,
        },
      ],
      unresolved: [],
    });
  });

  it("lists an old run's name that no shape has", () => {
    const naming = [
      task("old", { input: "Workflow: gone\n\nx", state: "completed" }),
    ];
    const { workflows } = list({ naming, shapes: shapesFake() });
    expect(workflows).toStrictEqual([
      {
        name: "gone",
        owner: "shared",
        steps: 0,
        attachedBy: [],
        runs: 1,
        running: 0,
      },
    ]);
  });

  it("attaches the names of agents and teams, and tells those no shape has", () => {
    const by = recommending(
      { lead: ["dev-change", "ghost"], builder: ["dev-change"] },
      { dev: ["dev-change", "loop"], ops: ["nothing"] },
    );
    const { workflows, unresolved } = list({ by });
    expect(workflows).toMatchObject([
      {
        name: "dev-change",
        attachedBy: ["agent:lead", "agent:builder", "team:dev"],
      },
      { name: "loop", attachedBy: ["team:dev"] },
    ]);
    expect(unresolved).toStrictEqual([
      { by: "agent:lead", name: "ghost" },
      { by: "team:ops", name: "nothing" },
    ]);
  });

  it("does not say that a shape out of use is not there", () => {
    const shapes = shapesFake([], [], ["paused"]);
    const by = recommending({ lead: ["paused"] });
    expect(list({ shapes, by })).toStrictEqual({
      workflows: [],
      unresolved: [],
    });
  });

  it("takes a plugin's name with or without its prefix, its own shape first", () => {
    const shapes = shapesFake([
      shape("audio.change"),
      shape("audio.mix"),
      shape("change"),
      shape("dev-change"),
    ]);
    const by = recommending(
      { "audio.a": ["change", "audio.mix", "dev-change"], lead: ["mix"] },
      { "audio.dev": ["mix"] },
    );
    const { workflows, unresolved } = list({ shapes, by });
    expect(workflows.map((w) => [w.name, w.attachedBy])).toStrictEqual([
      ["audio.change", ["agent:audio.a"]],
      ["audio.mix", ["agent:audio.a", "team:audio.dev"]],
      ["change", []],
      ["dev-change", ["agent:audio.a"]],
    ]);
    expect(unresolved).toStrictEqual([{ by: "agent:lead", name: "mix" }]);
  });

  it("counts old runs and the open ones, not a step's own subtask", () => {
    const { workflows } = list({
      naming: [
        task("step", { parentTaskId: "open" }),
        task("open"),
        task("queued", { state: "submitted" }),
        task("done", { state: "completed" }),
        task("l", { input: "Workflow: loop\n\nx", state: "failed" }),
      ],
    });
    expect(workflows).toMatchObject([
      { name: "dev-change", runs: 3, running: 2 },
      { name: "loop", runs: 1, running: 0 },
    ]);
  });

  it("counts a prose request's task once as the run of its steps, open while it is", () => {
    const lead = task("lead", { input: "# Reorganise\n\nuse `dev-change`." });
    const step = { parentTaskId: "lead", state: "completed" as const };
    const { workflows } = list({
      naming: [task("s1", step), task("s2", step)],
      others: [lead],
    });
    expect(workflows[0]).toMatchObject({ runs: 1, running: 1 });
  });
});
