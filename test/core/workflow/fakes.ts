// Small typed fakes for the workflow use cases: tasks, runs, shapes, agents and teams in memory.

import type { AgentListing } from "../../../src/core/agent/domain/model/agent-listing.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { ListAgentListingsPort } from "../../../src/core/agent/ports/in/list-agent-listings.port.ts";
import type { LoadTeamsPort } from "../../../src/core/agent/ports/in/load-teams.port.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type {
  TaskPlace,
  ThreadOwnerTask,
} from "../../../src/core/task/domain/model/task-place.ts";
import type { ListWorkflowTasksPort } from "../../../src/core/task/ports/in/list-workflow-tasks.port.ts";
import type {
  ShapeSummary,
  ShapeView,
} from "../../../src/core/workflow/domain/model/shape-runs.ts";
import type { WorkflowStep } from "../../../src/core/workflow/domain/model/workflow-listing.ts";
import type { ShapeRunsReader } from "../../../src/core/workflow/ports/out/shape-runs.reader.ts";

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

/** A step for each name; `build:builder` names its agent too. */
const step = (text: string): WorkflowStep => {
  const [id = "", agent] = text.split(":");
  return { id, title: id, ...(agent && { agent }) };
};

export const shape = (
  name: string,
  steps: string[] = [],
  over: Partial<ShapeSummary> = {},
): ShapeSummary => ({
  name,
  owner: "shared",
  description: `${name} shape`,
  steps: steps.map(step),
  runs: 0,
  running: 0,
  ...over,
});

/** `unlisted` are names of shapes that are not in use and never ran. */
export const shapesFake = (
  shapes: ShapeSummary[] = [],
  runs: ShapeView["runs"] = [],
  unlisted: string[] = [],
): ShapeRunsReader => ({
  shapes: () => shapes,
  names: () => [...shapes.map((s) => s.name), ...unlisted],
  shape: (name) => {
    const summary = shapes.find((s) => s.name === name);
    return summary ? { summary, steps: [...summary.steps], runs } : null;
  },
});

/** Agents and teams by id, with the names their `workflows:` give. */
export const recommending = (
  agents: Record<string, string[]> = {},
  teams: Record<string, string[]> = {},
): { listings: ListAgentListingsPort; teams: LoadTeamsPort } => ({
  listings: {
    execute: () =>
      Object.entries(agents).map(([id, names]) => ({
        id,
        spec: {
          id,
          workflows: names.map((name) => ({ name, from: "agent" })),
        } as unknown as AgentSpec,
      })) as AgentListing[],
  },
  teams: {
    execute: () => ({
      teams: Object.entries(teams).map(([id, workflowNames]) => ({
        id,
        name: id,
        description: id,
        lead: "lead",
        members: [],
        workflowNames,
        charter: "",
        dir: `/r/teams/${id}`,
      })),
      errors: [],
    }),
  },
});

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
