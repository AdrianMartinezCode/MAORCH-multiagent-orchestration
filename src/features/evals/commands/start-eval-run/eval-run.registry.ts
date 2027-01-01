// The suite runs this process works on, each with what a cancel changes mid-run
// (ADR 0168 §3). It holds state and does nothing.

export type LiveRun = {
  /** The run stops, and the trial in flight is dropped. */
  canceled: boolean;
  /** The task of the trial in flight. */
  taskId: string | null;
};

export class EvalRunRegistry {
  private readonly runs = new Map<string, LiveRun>();

  add(runId: string): void {
    this.runs.set(runId, { canceled: false, taskId: null });
  }

  /** Null when this process does not work on the run. */
  get(runId: string): Readonly<LiveRun> | null {
    return this.runs.get(runId) ?? null;
  }

  cancel(runId: string): void {
    const run = this.runs.get(runId);
    if (run) run.canceled = true;
  }

  setTask(runId: string, taskId: string | null): void {
    const run = this.runs.get(runId);
    if (run) run.taskId = taskId;
  }

  remove(runId: string): void {
    this.runs.delete(runId);
  }
}
