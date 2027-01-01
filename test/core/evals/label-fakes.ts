import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../src/core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../../src/core/task/ports/in/list-subtasks.port.ts";
import type { FindTaskChainQuery } from "../../../src/core/task/queries/find-task-chain/find-task-chain.query.ts";
import type { ListSubtasksQuery } from "../../../src/core/task/queries/list-subtasks/list-subtasks.query.ts";
import type { EvalItem } from "../../../src/features/evals/domain/model/judge.ts";
import type { JudgedItem } from "../../../src/features/evals/domain/model/judged-item.ts";
import type { Label } from "../../../src/features/evals/domain/model/label.ts";
import type {
  LabelJob,
  LabellingSettings,
} from "../../../src/features/evals/domain/model/label-job.ts";
import type { LabellingItem } from "../../../src/features/evals/domain/model/labelling-item.ts";
import type { JudgedItemReader } from "../../../src/features/evals/ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../../src/features/evals/ports/out/label.repository.ts";
import type { LabelJobRepository } from "../../../src/features/evals/ports/out/label-job.repository.ts";
import { aTask } from "../fakes/a-task.ts";
import { aRun, FakeEvalRuns } from "./fakes.ts";
import type { TrackedUnitOfWork } from "./report-fakes.ts";

export const NOW = Date.parse("2026-03-02T10:00:00.000Z");
export const AT = "2026-03-02T10:00:00.000Z";
export const clock = { now: () => NOW };

export const aJob = (over: Partial<LabelJob> = {}): LabelJob => ({
  id: "j_1",
  taskId: "t_1",
  rubric: "clarity",
  rubricSha: "abc",
  attempt: 1,
  labelTaskId: "t_label",
  state: "working",
  verdict: null,
  rationale: null,
  evidence: [],
  error: null,
  model: null,
  createdAt: AT,
  endedAt: null,
  ...over,
});

export const aLabel = (over: Partial<Label> = {}): Label => ({
  id: "l_1",
  taskId: "t_1",
  rubric: "clarity",
  verdict: "pass",
  by: "human",
  split: "dev",
  at: AT,
  ...over,
});

export const aJudged = (over: Partial<JudgedItem> = {}): JudgedItem => ({
  taskId: "t_1",
  agent: "worker",
  rubric: "clarity",
  rubricSha: "abc",
  judgeModel: "m1",
  verdict: "pass",
  reason: "fine",
  at: "2026-03-01T00:00:00.000Z",
  ...over,
});

export const anItem = (over: Partial<EvalItem> = {}): EvalItem => ({
  taskId: "t_1",
  agent: "worker",
  input: "do it",
  result: "all done",
  trajectory: [],
  rubric: {
    name: "clarity",
    text: "## Pass",
    sha: "abc",
  },
  ...over,
});

export const aLabellingItem = (
  over: Partial<LabellingItem> = {},
): LabellingItem => ({
  taskId: "t_1",
  rubric: "clarity",
  rubricSha: "abc",
  agent: "worker",
  state: "queued",
  reason: null,
  labelTaskId: null,
  attempts: 0,
  startedAt: null,
  label: null,
  agentVerdict: null,
  rationale: null,
  evidence: [],
  costUsd: null,
  error: null,
  judges: [],
  feedback: null,
  judgedAt: "2026-03-01T00:00:00.000Z",
  ...over,
});

export class FakeLabels implements Pick<LabelRepository, "add" | "list"> {
  readonly added: { label: Label; inside: boolean }[] = [];
  readonly listed: (string | undefined)[] = [];

  constructor(
    public rows: Label[] = [],
    private readonly unitOfWork?: TrackedUnitOfWork,
  ) {}

  add(label: Label): void {
    this.added.push({ label, inside: this.unitOfWork?.inside ?? false });
    this.rows.push(label);
  }

  list(rubric?: string): Label[] {
    this.listed.push(rubric);
    return this.rows.filter((l) => rubric === undefined || l.rubric === rubric);
  }
}

export class FakeLabelJobs implements LabelJobRepository {
  readonly inserted: { job: LabelJob; inside: boolean }[] = [];
  readonly updated: {
    id: string;
    patch: Parameters<LabelJobRepository["update"]>[1];
    inside: boolean;
  }[] = [];
  readonly spendSince: string[] = [];
  spentUsd = 0;
  current: LabellingSettings = {
    enabled: true,
    maxRunning: 2,
    dailyUsd: 10,
    taskUsd: 0.5,
  };

  constructor(
    public rows: LabelJob[] = [],
    private readonly unitOfWork?: TrackedUnitOfWork,
  ) {}

  settings(): LabellingSettings {
    return this.current;
  }

  setSettings(patch: Partial<LabellingSettings>): LabellingSettings {
    this.current = { ...this.current, ...patch };
    return this.current;
  }

  list(): LabelJob[] {
    return [...this.rows];
  }

  insert(job: LabelJob): void {
    this.inserted.push({ job, inside: this.unitOfWork?.inside ?? false });
    this.rows.push(job);
  }

  update(id: string, patch: Parameters<LabelJobRepository["update"]>[1]): void {
    this.updated.push({
      id,
      patch,
      inside: this.unitOfWork?.inside ?? false,
    });
    this.rows = this.rows.map((j) => (j.id === id ? { ...j, ...patch } : j));
  }

  byTask(labelTaskId: string): LabelJob | null {
    return this.rows.find((j) => j.labelTaskId === labelTaskId) ?? null;
  }

  spend(sinceIso: string): number {
    this.spendSince.push(sinceIso);
    return this.spentUsd;
  }
}

export class FakeJudged implements Pick<JudgedItemReader, "items"> {
  readonly asked: { rubric?: string; taskId?: string }[] = [];

  constructor(private readonly rows: JudgedItem[] = []) {}

  items(filter: { rubric?: string; taskId?: string }): JudgedItem[] {
    this.asked.push(filter);
    return this.rows.filter(
      (r) => filter.rubric === undefined || r.rubric === filter.rubric,
    );
  }
}

/** The chain of a task: itself, then the tasks given as above it. */
export class FakeChains implements FindTaskChainPort {
  readonly tasks = new Map<string, Task>();
  readonly above = new Map<string, Task[]>();

  constructor(...tasks: Task[]) {
    for (const t of tasks) this.tasks.set(t.id, t);
  }

  execute(query: FindTaskChainQuery): Task[] {
    const task = this.tasks.get(query.id);
    return task ? [task, ...(this.above.get(task.id) ?? [])] : [];
  }
}

export class FakeSubtasks implements ListSubtasksPort {
  constructor(private readonly children: Record<string, Task[]> = {}) {}

  execute(query: ListSubtasksQuery): Task[] {
    return this.children[query.taskId] ?? [];
  }
}

/** `e_h` is a run of the holdout suite. */
export const holdoutRuns = () =>
  new FakeEvalRuns(aRun({ id: "e_h", suite: "holdout" }));

export const aHeldOutTask = (id: string): Task =>
  aTask({ id, requestedBy: "evals:e_h" });
