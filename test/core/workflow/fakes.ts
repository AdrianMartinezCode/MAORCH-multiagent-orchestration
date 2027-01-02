// Small typed fakes for the workflow use cases: tasks and workflow folders in memory.

import { vi } from "vitest";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type {
  TaskPlace,
  ThreadOwnerTask,
} from "../../../src/core/task/domain/model/task-place.ts";
import type { ListSubtasksPort } from "../../../src/core/task/ports/in/list-subtasks.port.ts";
import type { ListWorkflowTasksPort } from "../../../src/core/task/ports/in/list-workflow-tasks.port.ts";
import type {
  Workflow,
  WorkflowFile,
} from "../../../src/core/workflow/domain/model/workflow.ts";
import {
  stepsOf,
  type WorkflowEntry,
  type WorkflowListing,
} from "../../../src/core/workflow/domain/model/workflow-listing.ts";

/** The runs: the places of tasks, and the owner task of a thread. */
export const placesFake = (
  places: Record<string, TaskPlace> = {},
  owners: Record<string, ThreadOwnerTask> = {},
) => ({
  placesOf: (tasks: readonly string[]) =>
    new Map(
      tasks.flatMap((id): [string, TaskPlace][] => {
        const place = places[id];
        return place ? [[id, place]] : [];
      }),
    ),
  ownersIn: (threads: readonly string[]) =>
    new Map(
      threads.flatMap((thread): [string, ThreadOwnerTask][] => {
        const owner = owners[thread];
        return owner ? [[thread, owner]] : [];
      }),
    ),
});

/** No shape in the store. */
export const noShapes = {
  shapes: () => [],
  shape: () => null,
  names: () => [],
};

export const stepPlace = (shape: string, node: string): TaskPlace => ({
  kind: "step",
  run: `run-${shape}`,
  shape,
  within: [],
  node,
  execution: 1,
});

export const ownerPlace = (shape: string, ...older: string[]): TaskPlace => ({
  kind: "owner",
  runs: [
    { run: `run-${shape}`, shape },
    ...older.map((s) => ({ run: `run-${s}`, shape: s })),
  ],
});

export const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  agent: "lead",
  requestedBy: "human",
  thread: `task:${id}`,
  input: "Workflow: dev-change\n\nDo it",
  state: "working",
  costUsd: 0,
  createdAt: "2027-01-01T00:00:00.000Z",
  updatedAt: "2027-01-01T00:00:00.000Z",
  ...over,
});

/** Subtasks in the order of `all`: oldest first. */
export const listSubtasksOf = (all: Task[]): ListSubtasksPort => ({
  execute: ({ taskId }) => all.filter((t) => t.parentTaskId === taskId),
});

/** `naming` is listed as it is; parents are found in it or in `others`. */
export const listWorkflowTasksOf = (
  naming: Task[],
  others: Task[] = [],
): ListWorkflowTasksPort => ({
  execute: () =>
    naming.map((task) => ({
      task,
      parent:
        [...naming, ...others].find((t) => t.id === task.parentTaskId) ?? null,
    })),
});

const file = (
  name: string,
  agent: string,
  order: number,
  extra: Record<string, unknown> = {},
): WorkflowFile => ({
  name,
  path: `${name}.md`,
  group: "",
  description: name,
  agent,
  order,
  extra,
});

const workflow = (name: string, over: Partial<Workflow>): Workflow => ({
  name,
  description: `${name} workflow`,
  kind: "sequence",
  settings: {},
  body: "Body.",
  dir: `/w/${name}`,
  depth: 1,
  files: [],
  subs: [],
  ...over,
});

/** `builder` is named by two steps, so it has no single step. */
export const devChange = workflow("dev-change", {
  files: [
    file("spec", "lead", 1),
    file("build", "builder", 2),
    file("review", "reviewer", 3),
    file("fix", "builder", 4),
  ],
});

export const loop = workflow("loop", {
  kind: "verification-loop",
  settings: { max_iterations: 3 },
  files: [
    file("make", "builder", 1, { role: "maker" }),
    file("verify", "reviewer", 2, { role: "verifier" }),
  ],
});

export const adaptive = workflow("adaptive", {
  kind: "adaptive",
  files: [file("plan", "lead", 1)],
});

export const entry = (
  name: string,
  over: Partial<WorkflowEntry> = {},
): WorkflowEntry => ({
  name,
  owner: "shared",
  attachedBy: [],
  dir: `/w/${name}`,
  ...over,
});

export const listingOf = (
  over: Partial<WorkflowListing> = {},
): WorkflowListing => ({
  workflows: [entry("dev-change"), entry("loop"), entry("adaptive")],
  errors: [],
  unresolved: [],
  ...over,
});

/** A dir with no workflow here fails to load, like a broken folder. */
export const fakeWorkflows = (
  listing = listingOf(),
  loaded: Workflow[] = [devChange, loop, adaptive],
) => {
  const load = (dir: string): Workflow => {
    const wf = loaded.find((w) => w.dir === dir);
    if (!wf) throw new AgentConfigError(dir, null, "cannot load");
    return wf;
  };
  return {
    workflows: vi.fn(() => listing),
    workflow: vi.fn(load),
    workflowSteps: vi.fn((dir: string) => stepsOf(load(dir))),
  };
};
