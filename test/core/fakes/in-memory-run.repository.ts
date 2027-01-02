import { RunConflictError } from "../../../src/features/workflows/domain/errors/run-conflict.error.ts";
import { UnreadableRunError } from "../../../src/features/workflows/domain/errors/unreadable-run.error.ts";
import type {
  Attempt,
  AttemptKey,
  AttemptWork,
} from "../../../src/features/workflows/domain/model/attempt.ts";
import type { GraphRevision } from "../../../src/features/workflows/domain/model/graph-revision.ts";
import type { ShapeUse } from "../../../src/features/workflows/domain/model/shape-request.ts";
import type {
  RunSummary,
  StoredRun,
} from "../../../src/features/workflows/domain/model/stored-run.ts";
import type {
  RunFilter,
  RunRepository,
} from "../../../src/features/workflows/ports/out/run.repository.ts";

const sameKey = (a: AttemptKey, b: AttemptKey) =>
  a.runId === b.runId &&
  a.node === b.node &&
  a.execution === b.execution &&
  a.item === b.item &&
  a.try === b.try;

/** A message to the owner may be that of several attempts. */
const sameWork = (a: Attempt, b: Attempt) =>
  a.by !== undefined &&
  a.by.kind !== "message" &&
  a.by.kind === b.by?.kind &&
  a.by.id === b.by.id;

const byStart = (a: RunSummary, b: RunSummary) =>
  a.startedAt.localeCompare(b.startedAt);

function summaryOf({ state: _, ...summary }: StoredRun): RunSummary {
  return structuredClone(summary);
}

/** Keeps copies, so that nothing changes but by a write. */
export class InMemoryRunRepository implements RunRepository {
  private readonly runs = new Map<string, StoredRun>();
  private readonly revisions: GraphRevision[] = [];
  private readonly stored: Attempt[] = [];

  open(run: StoredRun, first: GraphRevision): void {
    if (this.runs.has(run.id)) {
      throw new RunConflictError(`The run \`${run.id}\` is stored.`);
    }
    if (run.parent && !this.runs.has(run.parent.runId)) {
      throw new RunConflictError(`There is no run \`${run.parent.runId}\`.`);
    }
    this.runs.set(run.id, structuredClone(run));
    this.revisions.push(structuredClone(first));
  }

  get(id: string): StoredRun | null {
    const run = this.runs.get(id);
    if (!run) return null;
    const at = this.graphs(id).find((g) => g.revision === run.state.revision);
    if (!at) throw new UnreadableRunError(id, "its graph is missing");
    const copy = structuredClone(run);
    return { ...copy, state: { ...copy.state, graph: at.graph } };
  }

  save(run: StoredRun): boolean {
    const held = this.runs.get(run.id);
    if (held?.counter !== run.counter) return false;
    const { result: _r, budgetUsd: _b, endedAt: _e, ...kept } = held;
    this.runs.set(
      run.id,
      structuredClone({
        ...kept,
        status: run.status,
        ...(run.result === undefined ? {} : { result: run.result }),
        ...(run.budgetUsd === undefined ? {} : { budgetUsd: run.budgetUsd }),
        ...(run.endedAt === undefined ? {} : { endedAt: run.endedAt }),
        state: run.state,
        counter: run.counter + 1,
      }),
    );
    return true;
  }

  addGraph(revision: GraphRevision): void {
    this.known(revision.runId);
    const taken = this.revisions.some(
      (g) => g.runId === revision.runId && g.revision === revision.revision,
    );
    if (taken) {
      throw new RunConflictError(`Revision ${revision.revision} is stored.`);
    }
    this.revisions.push(structuredClone(revision));
  }

  graphs(runId: string): GraphRevision[] {
    return structuredClone(
      this.revisions
        .filter((g) => g.runId === runId)
        .sort((a, b) => a.revision - b.revision),
    );
  }

  addAttempt(attempt: Attempt): void {
    this.known(attempt.runId);
    const taken = this.stored.some(
      (a) => sameKey(a, attempt) || sameWork(attempt, a),
    );
    if (taken) {
      throw new RunConflictError("The attempt or its work is stored.");
    }
    this.stored.push(structuredClone(attempt));
  }

  changeAttempt(attempt: Attempt): void {
    const index = this.stored.findIndex((a) => sameKey(a, attempt));
    const old = this.stored[index];
    if (!old || old.state === "ended") {
      throw new RunConflictError("The attempt is not stored, or it ended.");
    }
    if (this.stored.some((a) => a !== old && sameWork(attempt, a))) {
      throw new RunConflictError("The work is that of another attempt.");
    }
    this.stored[index] = structuredClone(attempt);
  }

  attempts(runId: string): Attempt[] {
    return structuredClone(this.stored.filter((a) => a.runId === runId));
  }

  openRuns(): RunSummary[] {
    return this.summaries((r) => r.status === "open").sort(byStart);
  }

  ofOwnerTask(ownerTask: string): RunSummary[] {
    return this.summaries((r) => r.ownerTask === ownerTask).sort(byStart);
  }

  list(filter: RunFilter): RunSummary[] {
    const { ownerAgent, ownerTask, shapeId, ofShape, status, limit } = filter;
    const all = this.summaries(() => true)
      .reverse()
      .sort((a, b) => byStart(b, a));
    const { before } = filter;
    const from =
      before === undefined ? 0 : all.findIndex((r) => r.id === before) + 1;
    return all
      .slice(from)
      .filter(
        (r) =>
          (ownerAgent === undefined || r.ownerAgent === ownerAgent) &&
          (ownerTask === undefined || r.ownerTask === ownerTask) &&
          (shapeId === undefined || r.shape.id === shapeId) &&
          (ofShape === undefined ||
            r.shape.id === ofShape ||
            r.madeFrom?.id === ofShape) &&
          (status === undefined || r.status === status),
      )
      .slice(0, limit);
  }

  shapeUse(): Map<string, ShapeUse> {
    const use = new Map<string, ShapeUse>();
    const count = (shape: string, own: boolean, r: RunSummary) => {
      const had = use.get(shape) ?? { runs: 0, open: 0, adapted: 0 };
      const last = had.lastStartedAt ?? "";
      use.set(shape, {
        runs: had.runs + (own ? 1 : 0),
        open: had.open + (own && r.status === "open" ? 1 : 0),
        adapted: had.adapted + (own ? 0 : 1),
        lastStartedAt: r.startedAt > last ? r.startedAt : last,
      });
    };
    for (const r of this.summaries(() => true)) {
      count(r.shape.id, true, r);
      if (r.madeFrom && r.madeFrom.id !== r.shape.id) {
        count(r.madeFrom.id, false, r);
      }
    }
    return use;
  }

  summary(id: string): RunSummary | null {
    return this.summaries((r) => r.id === id)[0] ?? null;
  }

  attemptOfTask(taskId: string): Attempt | null {
    return this.attemptOf("task", taskId);
  }

  attemptOfQuestion(questionId: string): Attempt | null {
    return this.attemptOf("question", questionId);
  }

  attemptOfRun(runId: string): Attempt | null {
    return this.attemptOf("run", runId);
  }

  private attemptOf(kind: AttemptWork["kind"], id: string): Attempt | null {
    const found = this.stored.find(
      (a) => a.by?.kind === kind && a.by.id === id,
    );
    return found ? structuredClone(found) : null;
  }

  private known(runId: string): void {
    if (!this.runs.has(runId)) {
      throw new RunConflictError(`There is no run \`${runId}\`.`);
    }
  }

  /** In the order the runs were stored. */
  private summaries(keep: (run: StoredRun) => boolean): RunSummary[] {
    return [...this.runs.values()].filter(keep).map(summaryOf);
  }
}
