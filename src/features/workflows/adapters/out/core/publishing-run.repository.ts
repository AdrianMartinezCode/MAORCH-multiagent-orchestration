import type { EventPublisher } from "../../../../../core/shared/event.publisher.ts";
import type { Attempt } from "../../../domain/model/attempt.ts";
import type { GraphRevision } from "../../../domain/model/graph-revision.ts";
import type { StoredRun } from "../../../domain/model/stored-run.ts";
import type {
  RunFilter,
  RunRepository,
} from "../../../ports/out/run.repository.ts";

/**
 * Runs that say `workflow_run_changed` on the live events after their writes,
 * once for each run however many writes a commit had. A transaction is
 * synchronous, so a microtask always comes after the outermost one is over.
 */
export class PublishingRunRepository implements RunRepository {
  private readonly changed = new Set<string>();

  constructor(
    private readonly inner: RunRepository,
    private readonly events: EventPublisher,
  ) {}

  open(run: StoredRun, first: GraphRevision): void {
    this.inner.open(run, first);
    this.tell(run.id);
  }

  save(run: StoredRun): boolean {
    const saved = this.inner.save(run);
    if (saved) this.tell(run.id);
    return saved;
  }

  addGraph(revision: GraphRevision): void {
    this.inner.addGraph(revision);
    this.tell(revision.runId);
  }

  addAttempt(attempt: Attempt): void {
    this.inner.addAttempt(attempt);
    this.tell(attempt.runId);
  }

  changeAttempt(attempt: Attempt): void {
    this.inner.changeAttempt(attempt);
    this.tell(attempt.runId);
  }

  get(id: string) {
    return this.inner.get(id);
  }

  summary(id: string) {
    return this.inner.summary(id);
  }

  graphs(runId: string) {
    return this.inner.graphs(runId);
  }

  attempts(runId: string) {
    return this.inner.attempts(runId);
  }

  openRuns() {
    return this.inner.openRuns();
  }

  ofOwnerTask(ownerTask: string) {
    return this.inner.ofOwnerTask(ownerTask);
  }

  list(filter: RunFilter) {
    return this.inner.list(filter);
  }

  shapeUse() {
    return this.inner.shapeUse();
  }

  attemptOfTask(taskId: string) {
    return this.inner.attemptOfTask(taskId);
  }

  attemptOfQuestion(questionId: string) {
    return this.inner.attemptOfQuestion(questionId);
  }

  attemptOfRun(runId: string) {
    return this.inner.attemptOfRun(runId);
  }

  private tell(id: string): void {
    if (this.changed.size === 0) queueMicrotask(() => this.flush());
    this.changed.add(id);
  }

  private flush(): void {
    const ids = [...this.changed];
    this.changed.clear();
    for (const id of ids) {
      const run = this.found(id);
      // A new run whose transaction was undone is not there.
      if (!run) continue;
      this.events.publish({
        type: "workflow_run_changed",
        run: id,
        counter: run.counter,
        status: run.status,
        task: run.ownerTask,
        ...(run.parent && { parent: run.parent.runId }),
      });
    }
  }

  /** Nobody waits for the microtask: a store that was closed since is no error. */
  private found(id: string) {
    try {
      return this.inner.summary(id);
    } catch {
      return null;
    }
  }
}
