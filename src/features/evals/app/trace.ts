// `get_task_trace` (ADR 0162 §6): a task a holdout run made is refused before any
// of it is read (ADR 0167). The rules are in domain/model/{held-out,task-trace}.ts;
// reads come in through ports, so this holds no store.
import { heldOut as held } from "../domain/model/held-out.ts";
import type { TrajectoryStep } from "../domain/model/judge.ts";
import {
  heldOutTask,
  type TraceTask,
  traceText,
} from "../domain/model/task-trace.ts";

export type TraceSource = {
  task(
    id: string,
  ): (TraceTask & { thread: string; requestedBy: string }) | null;
  /** The task and the tasks above it, nearest first. */
  chain(id: string): { requestedBy: string }[];
  /** The tool calls of a thread with the gate's decisions, oldest first. */
  trajectory(thread: string): TrajectoryStep[];
  /** The suite of a run, or null for an unknown run. */
  suiteOf(runId: string): string | null;
};

/** Whether the task, or one above it, was requested by a run of the holdout suite. */
export function heldOut(src: TraceSource, id: string): boolean {
  return held(src.chain(id), (runId) => src.suiteOf(runId));
}

/** The trace as JSON text, or `error: ...`. `offset` (from 0) reads the steps from there on. */
export function taskTrace(
  src: TraceSource,
  id: string,
  offset?: number,
): string {
  const task = src.task(id);
  if (!task) return `error: no task ${id}`;
  if (heldOut(src, id)) return `error: ${heldOutTask(id)}`;
  const read = traceText(task, src.trajectory(task.thread), offset);
  return "error" in read ? `error: ${read.error}` : read.text;
}
