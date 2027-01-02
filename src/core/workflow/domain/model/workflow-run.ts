// Workflow runs, derived from tasks when the page asks; nothing is stored (ADR
// 0115). A task is about a workflow when its input starts `Workflow: <name>`.

import { Task } from "../../../task/domain/model/task.ts";
import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import { runWorkflowName } from "../../../task/domain/model/workflow-title.ts";
import type { WorkflowStep } from "./workflow-listing.ts";

/** One run in `GET /api/workflows/:name`. */
export type WorkflowRun = {
  task: string;
  title: string;
  state: Task["state"];
  /** Who answers the task while it waits. */
  requestedBy: Task["requestedBy"];
  costUsd: number;
  budgetUsd?: number;
  /** The id of the step the run is at. */
  step?: string;
  /** Its place in the workflow, from 1. */
  stepIndex?: number;
  /** How many steps the workflow has. */
  steps: number;
  thread: string;
  createdAt: string;
};

/**
 * What the page shows on a task or a thread that is about a workflow: its name
 * and the step it is at (ADR 0115). Never stored.
 */
export type RunLabel = { readonly workflow: string; readonly step?: string };

/** The label of a task that is in a run: its step, or its newest run. */
export function placeLabel(place: TaskPlace): RunLabel {
  return place.kind === "step"
    ? { workflow: place.shape, step: place.node }
    : { workflow: place.runs[0].shape };
}

/** Where an open run is, for the step chip: `verify 2/3`, `build 3/5`. */
export type KindRunStep = { step: string; stepIndex: number; steps: number };

/** A subtask whose parent names the same workflow. */
export function isStep(task: Task, parent: Task | null): boolean {
  return (
    parent !== null &&
    runWorkflowName(parent.input) === runWorkflowName(task.input)
  );
}

/** The run a workflow task belongs to: its parent when that names no workflow, else itself. */
export function runOf(task: Task, parent: Task | null): Task {
  return parent && runWorkflowName(parent.input) === undefined ? parent : task;
}

/**
 * The step an open task is at: the step whose agent is the agent of its newest
 * open subtask, or of the task itself when none is open. None when the task is
 * over, when no step names that agent, or when two do (`build` and `fix` can
 * share an agent, and the task cannot say which).
 */
export function stepOf(
  task: Task,
  steps: WorkflowStep[],
  children: Task[],
): WorkflowStep | undefined {
  if (Task.isFinal(task.state)) return undefined;
  const open = children.filter((c) => !Task.isFinal(c.state));
  const agent = (open[open.length - 1] ?? task).agent;
  const named = steps.filter((s) => s.agent === agent);
  return named.length === 1 ? named[0] : undefined;
}

/**
 * The runs that only the text tells of: a task that is in the run tables is
 * neither listed as a run of its own nor as the run of another task.
 */
export function textRuns(
  workflowTasks: readonly { task: Task; parent: Task | null }[],
  places: {
    placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
  },
): { name: string; task: Task }[] {
  const placed = places.placesOf(
    workflowTasks.flatMap(({ task, parent }) =>
      parent ? [task.id, parent.id] : [task.id],
    ),
  );
  return runTasks(
    workflowTasks.filter(({ task }) => !placed.has(task.id)),
  ).filter((run) => !placed.has(run.task.id));
}

/**
 * Every run of every workflow, each once, newest first. A run is the first task
 * of its workflow: the subtasks a lead hands out with the same `Workflow:`
 * header are its steps, not runs of their own. When the lead's own task names
 * no workflow (a request written as prose, with the workflow in its body), that
 * task is the run of the steps below it.
 */
export function runTasks(
  workflowTasks: readonly { task: Task; parent: Task | null }[],
): { name: string; task: Task }[] {
  const seen = new Set<string>();
  const out: { name: string; task: Task }[] = [];
  for (const { task: t, parent } of workflowTasks) {
    const name = runWorkflowName(t.input);
    if (name === undefined) continue;
    if (isStep(t, parent)) continue;
    const task = runOf(t, parent);
    const key = `${name}\0${task.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, task });
  }
  return out.sort((a, b) =>
    a.task.createdAt < b.task.createdAt
      ? 1
      : a.task.createdAt > b.task.createdAt
        ? -1
        : 0,
  );
}
