import type { UseCase } from "../../../src/core/shared/use-case.ts";
import type { EvalCase } from "../../../src/features/evals/domain/model/case.ts";
import type { EvalResult } from "../../../src/features/evals/domain/model/eval-result.ts";
import type {
  EvalRun,
  EvalRunWait,
} from "../../../src/features/evals/domain/model/eval-run.ts";
import type { Rubric } from "../../../src/features/evals/domain/model/rubric.ts";
import type { EvalRunRepository } from "../../../src/features/evals/ports/out/eval-run.repository.ts";
import type { RubricRepository } from "../../../src/features/evals/ports/out/rubric.repository.ts";
import type { RunProcessGateway } from "../../../src/features/evals/ports/out/run-process.gateway.ts";

/** Any in port: records what it was asked and answers with `answer`. */
export class FakeUseCase<I, O> implements UseCase<I, O> {
  readonly asked: I[] = [];

  constructor(public answer: (input: I) => O) {}

  execute(input: I): O {
    this.asked.push(input);
    return this.answer(input);
  }
}

export class ShortIds {
  private taken = 0;

  shortId(): string {
    this.taken += 1;
    return String(this.taken);
  }
}

export class FakeEvalRuns implements EvalRunRepository {
  readonly runs = new Map<string, EvalRun>();
  readonly rows: EvalResult[] = [];
  readonly waiting = new Map<string, EvalRunWait>();
  readonly interrupted: string[] = [];

  constructor(...runs: EvalRun[]) {
    for (const r of runs) this.runs.set(r.id, r);
  }

  create(run: EvalRun): void {
    this.runs.set(run.id, run);
  }

  finish(
    id: string,
    end: { status: string; costUsd: number; endedAt: string },
  ): void {
    const run = this.runs.get(id);
    if (run) this.runs.set(id, { ...run, ...end });
  }

  running(): EvalRun[] {
    return [...this.runs.values()].filter((r) => r.status === "running");
  }

  interrupt(id: string, endedAt: string): void {
    const run = this.runs.get(id);
    if (run?.status !== "running") return;
    this.interrupted.push(id);
    this.runs.set(id, { ...run, status: "interrupted", endedAt });
  }

  get(id: string): EvalRun | null {
    return this.runs.get(id) ?? null;
  }

  addWait(wait: EvalRunWait): void {
    this.waiting.set(wait.runId, wait);
  }

  takeWait(runId: string): EvalRunWait | null {
    const wait = this.waiting.get(runId) ?? null;
    this.waiting.delete(runId);
    return wait;
  }

  waits(): EvalRunWait[] {
    return [...this.waiting.values()];
  }

  list(target?: string): EvalRun[] {
    return [...this.runs.values()].filter(
      (r) => target === undefined || r.target === target,
    );
  }

  addResult(result: EvalResult): void {
    this.rows.push(result);
  }

  results(runId: string): EvalResult[] {
    return this.rows.filter((r) => r.runId === runId);
  }

  setConclusions(): void {}

  costs(): { startedAt: string; costUsd: number }[] {
    return [];
  }
}

export class FakeRubrics implements RubricRepository {
  constructor(private readonly rubrics: Rubric[] = [aRubric()]) {}

  find(name: string): Rubric | null {
    return this.rubrics.find((r) => r.name === name) ?? null;
  }
}

export class FakeProcess implements RunProcessGateway {
  readonly pid = 10;
  readonly host = "here";
  /** This process and another live one of this host. */
  readonly living = new Set<number>([10, 20]);

  alive(pid: number): boolean {
    return this.living.has(pid);
  }
  startedAt(_pid: number): number | null {
    return null;
  }
}

export const aRubric = (over: Partial<Rubric> = {}): Rubric => ({
  name: "clarity",
  description: "clear",
  text: "## Pass",
  sha: "abc",
  ...over,
});

export const aRun = (over: Partial<EvalRun> = {}): EvalRun => ({
  id: "e_1",
  target: "worker",
  suite: "regression",
  kind: "regression",
  gitSha: "sha",
  dirty: false,
  trials: 1,
  status: "running",
  costUsd: 0,
  createdBy: "lead",
  startedAt: "2026-01-01T00:00:00.000Z",
  endedAt: null,
  pid: 10,
  host: "here",
  ...over,
});

export const aResult = (over: Partial<EvalResult> = {}): EvalResult => ({
  id: "er_1",
  runId: "e_1",
  caseId: "c1",
  trial: 1,
  taskId: "t_1",
  dimension: "trial",
  verdict: "pass",
  value: 0.5,
  grader: "runner",
  reason: "ok",
  createdAt: "2026-01-01T00:00:00.000Z",
  judgeModel: null,
  resultHash: null,
  ...over,
});

export const aCase = (over: Partial<EvalCase> = {}): EvalCase => ({
  target: "worker",
  id: "c1",
  file: "agents/worker/evals/regression/c1.md",
  suite: "regression",
  heldout: false,
  trials: 1,
  workspace: { kind: "fixture", name: "empty" },
  checks: [{ dim: "success", kind: "state", state: "completed" }],
  judge: [],
  input: "do it",
  ...over,
});
