import type { Attempt } from "../../domain/model/attempt.ts";
import type { GraphRevision } from "../../domain/model/graph-revision.ts";
import type { ShapeUse } from "../../domain/model/shape-request.ts";
import type {
  RunStatus,
  RunSummary,
  StoredRun,
} from "../../domain/model/stored-run.ts";

export type RunFilter = {
  readonly ownerAgent?: string;
  readonly ownerTask?: string;
  readonly shapeId?: string;
  /** Runs of any version of the shape, and those adapted from it. */
  readonly ofShape?: string;
  /** Only what comes after this run in the order of the list. */
  readonly before?: string;
  readonly status?: RunStatus;
  /** Left out, every run that matches. */
  readonly limit?: number;
};

/**
 * Runs, every graph each had, and their attempts. Nothing is deleted. A write
 * that the stored rows do not allow throws `RunConflictError`.
 */
export interface RunRepository {
  /** Stores a new run and its first graph, both or neither. */
  open(run: StoredRun, first: GraphRevision): void;
  /**
   * The run whole, with the graph of the revision its state is at. Throws
   * `UnreadableRunError` for a stored one that no longer reads.
   */
  get(id: string): StoredRun | null;
  /**
   * Stores the status, result, budget, end and state of a run, and counts the
   * write, only if its counter is still `run.counter`. Says whether it did; a
   * caller that writes again reads the run again.
   */
  save(run: StoredRun): boolean;
  /** Stores one more graph of a run. */
  addGraph(revision: GraphRevision): void;
  /**
   * Every graph the run had, the first one first. Throws `UnreadableRunError`.
   */
  graphs(runId: string): readonly GraphRevision[];
  /**
   * Stores a new attempt. Refused when its run has one of that node, execution,
   * item and try, or when its task, nested run or question has one already.
   */
  addAttempt(attempt: Attempt): void;
  /**
   * Replaces what is stored of the attempt with the same key. Refused when it
   * ended, and for the task, nested run or question of another.
   */
  changeAttempt(attempt: Attempt): void;
  /** In the order they were added. Throws `UnreadableRunError`. */
  attempts(runId: string): readonly Attempt[];
  /** The open runs, in the order they started. */
  openRuns(): readonly RunSummary[];
  /** The runs of the owner's task, of every status, in the order they started. */
  ofOwnerTask(ownerTask: string): readonly RunSummary[];
  /** The newest first, of those that match everything the filter names. */
  list(filter: RunFilter): readonly RunSummary[];
  /** One run without its state, also when that no longer reads. */
  summary(id: string): RunSummary | null;
  /** The use of every shape that ran or was adapted, by shape id. */
  shapeUse(): ReadonlyMap<string, ShapeUse>;
  attemptOfTask(taskId: string): Attempt | null;
  attemptOfQuestion(questionId: string): Attempt | null;
  /** The attempt that the nested run carries out. */
  attemptOfRun(runId: string): Attempt | null;
}
