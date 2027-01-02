// The run and judge use cases over a test's scripted fakes: a task service that
// creates, waits for and cancels tasks by id, git, workspaces, commands and a
// store. The use cases are the real ones, waiting for a task included.
import type { AgentSpec } from "../../src/core/agent/domain/model/agent-spec.ts";
import { Task } from "../../src/core/task/domain/model/task.ts";
import { AwaitEvalTaskUseCase } from "../../src/features/evals/commands/await-eval-task/await-eval-task.use-case.ts";
import { CancelEvalRunCommand } from "../../src/features/evals/commands/cancel-eval-run/cancel-eval-run.command.ts";
import { CancelEvalRunUseCase } from "../../src/features/evals/commands/cancel-eval-run/cancel-eval-run.use-case.ts";
import { JudgeItemCommand } from "../../src/features/evals/commands/judge-item/judge-item.command.ts";
import { JudgeItemUseCase } from "../../src/features/evals/commands/judge-item/judge-item.use-case.ts";
import { JudgeSampleCommand } from "../../src/features/evals/commands/judge-sample/judge-sample.command.ts";
import { JudgeSampleUseCase } from "../../src/features/evals/commands/judge-sample/judge-sample.use-case.ts";
import { RunTrialUseCase } from "../../src/features/evals/commands/run-trial/run-trial.use-case.ts";
import { EvalRunRegistry } from "../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import { StartEvalRunCommand } from "../../src/features/evals/commands/start-eval-run/start-eval-run.command.ts";
import { StartEvalRunUseCase } from "../../src/features/evals/commands/start-eval-run/start-eval-run.use-case.ts";
import { EvalItemRefusedError } from "../../src/features/evals/domain/errors/eval-item-refused.error.ts";
import { EvalRunRefusedError } from "../../src/features/evals/domain/errors/eval-run-refused.error.ts";
import type { EvalCase } from "../../src/features/evals/domain/model/case.ts";
import type { EvalResult } from "../../src/features/evals/domain/model/eval-result.ts";
import type { EvalRun } from "../../src/features/evals/domain/model/eval-run.ts";
import {
  type EvalItem,
  JUDGE_TARGET,
} from "../../src/features/evals/domain/model/judge.ts";
import type { Profile } from "../../src/features/evals/domain/model/profile.ts";
import type { Rubric } from "../../src/features/evals/domain/model/rubric.ts";
import type { TaskCounts } from "../../src/features/evals/domain/model/scorecard-fact.ts";
import type { EvalVersionGateway } from "../../src/features/evals/ports/out/eval-version.gateway.ts";
import type { JudgedItemReader } from "../../src/features/evals/ports/out/judged-item.reader.ts";
import type { TrialWorkspaceGateway } from "../../src/features/evals/ports/out/trial-workspace.gateway.ts";
import { ListSamplePicksUseCase } from "../../src/features/evals/queries/list-sample-picks/list-sample-picks.use-case.ts";
import { aTask } from "../core/fakes/a-task.ts";
import { ImmediateUnitOfWork } from "../core/fakes/immediate-unit-of-work.ts";

export type TaskRequest = {
  target: string;
  input: string;
  workspace?: string;
  budgetUsd?: number;
  requestedBy: string;
};

export type TaskSnapshot = {
  state: string;
  result: string | null;
  costUsd: number;
};

export type CommandOutcome =
  | { allowed: false; reason: string }
  | { allowed: true; exitCode: number | null; output: string };

export type TaskFakes = {
  /** An error is the reason the task service refuses. */
  create(
    req: TaskRequest,
  ): Promise<{ id: string; budgetUsd?: number } | { error: string }>;
  /** The task as it stands; one that is not final is taken as timed out. */
  waitFinal(id: string, timeoutMs: number): Promise<TaskSnapshot>;
  cancel(id: string): Promise<void>;
};

export type JudgeFakes = {
  rubric(name: string): Rubric | null;
  model(): string;
  item(taskId: string, rubric: string): { item: EvalItem } | { error: string };
};

type Clock = { now(): number };
type Ids = { shortId(): string };

export type JudgeDeps = {
  store: {
    addResult(result: EvalResult): void;
    cachedVerdict: JudgedItemReader["cachedVerdict"];
  };
  tasks: TaskFakes;
  judge?: JudgeFakes;
  clock: Clock;
  ids: Ids;
};

export type RunnerDeps = JudgeDeps & {
  store: JudgeDeps["store"] & {
    createRun(run: EvalRun): void;
    finishRun(
      id: string,
      end: { status: string; costUsd: number; endedAt: string },
    ): void;
    taskCounts(id: string, tree: boolean): TaskCounts;
  };
  tasks: TaskFakes & { workdir(id: string): string | null };
  git: Pick<EvalVersionGateway, "version" | "changedFiles">;
  workspaces: Pick<TrialWorkspaceGateway, "create" | "cleanup">;
  /** What the gate and the shell say of a case's command. */
  commands: {
    run(target: string, cmd: string, cwd: string): Promise<CommandOutcome>;
    /** The gate's refusal of a command, before it is run. */
    refusal?(cmd: string): string | null;
  };
  cases: () => EvalCase[];
  casesAt?: EvalVersionGateway["casesAt"];
  proc?: { pid: number; host: string };
};

export type SampleDeps = JudgeDeps & {
  store: JudgeDeps["store"] & {
    sampleTasks: JudgedItemReader["candidates"];
    realJudgeRows: JudgedItemReader["realRows"];
  };
  /** The eval profiles there are; an agent's profile has its name. */
  profiles: Profile[];
  /** The profile an agent names, when it is not its own id. */
  profileName?: (agent: string) => string;
  labeller?: (agent: string) => boolean;
  parallel?: number;
};

const DAY_MS = 86_400_000;

/** The parts judging a pick needs, over the fakes. */
function judging(
  deps: JudgeDeps,
  spec: (agent: string) => AgentSpec = (id) => ({ id }) as AgentSpec,
) {
  let waited = 0;
  const clock = { now: () => deps.clock.now() + waited };
  const createTask = {
    execute: async (c: {
      caller: string;
      agent: string;
      input: string;
      workspace?: string;
      budgetUsd?: number;
    }) => {
      const made = await deps.tasks.create({
        target: c.agent,
        input: c.input,
        ...(c.workspace !== undefined && { workspace: c.workspace }),
        ...(c.budgetUsd !== undefined && { budgetUsd: c.budgetUsd }),
        requestedBy: c.caller,
      });
      if ("error" in made) throw new EvalRunRefusedError(made.error);
      return aTask({
        ...(c.budgetUsd !== undefined && { budgetUsd: c.budgetUsd }),
        ...made,
      });
    },
  };
  const cancelTask = {
    execute: async (c: { taskId: string }) => {
      await deps.tasks.cancel(c.taskId);
      return aTask({ id: c.taskId, state: "canceled" });
    },
  };
  const waitForTask = {
    execute: async (q: { id: string; waitSeconds: number }) => {
      const snap = await deps.tasks.waitFinal(q.id, q.waitSeconds * 1000);
      const state = snap.state as Task["state"];
      // The wait's time is over: nothing will change this task.
      if (!Task.isFinal(state)) waited += DAY_MS;
      return aTask({
        id: q.id,
        state,
        ...(snap.result !== null && { result: snap.result }),
        costUsd: snap.costUsd,
      });
    },
  };
  const rubrics = {
    find: (name: string) => deps.judge?.rubric(name) ?? null,
  };
  const findAgent = {
    execute: ({ id }: { id: string }) =>
      id === JUDGE_TARGET
        ? ({ id, model: deps.judge?.model() } as AgentSpec)
        : spec(id),
  };
  const awaitEvalTask = new AwaitEvalTaskUseCase(
    waitForTask,
    cancelTask,
    clock,
  );
  const judgeItem = new JudgeItemUseCase(
    rubrics,
    findAgent,
    {
      cachedVerdict: (...key) => deps.store.cachedVerdict(...key),
      // Read only for an ended judge task, which these fakes keep none of.
      realRows: () => [],
    },
    {
      execute: ({ ref }) => {
        const at = ref.lastIndexOf(":");
        const made = deps.judge?.item(ref.slice(0, at), ref.slice(at + 1)) ?? {
          error: "no judge",
        };
        if ("error" in made) throw new EvalItemRefusedError(made.error);
        return made.item;
      },
    },
    createTask,
    awaitEvalTask,
    // These fakes keep no open judge task to wait on.
    { openTask: () => null, endedTask: () => null },
  );
  return {
    clock,
    createTask,
    cancelTask,
    awaitEvalTask,
    rubrics,
    findAgent,
    judgeItem,
  };
}

/** One item through `judge-item`. */
export function judgeItem(
  deps: JudgeDeps,
  req: {
    taskId: string;
    result: string | null;
    rubric: string;
    dim: string;
    requestedBy: string;
    leftUsd?: number;
  },
) {
  return judging(deps).judgeItem.execute(
    new JudgeItemCommand(
      req.taskId,
      req.result,
      req.rubric,
      req.dim,
      req.requestedBy,
      req.leftUsd,
    ),
  );
}

/** One call of `judge-sample`, judging one item at a time unless the deps say. */
export function judgeSample(
  deps: SampleDeps,
  asked: {
    target?: string;
    since?: string;
    stale?: boolean;
    maxItems?: number;
  } = {},
) {
  const parts = judging(
    deps,
    (id) =>
      ({
        id,
        evalProfile: deps.profileName?.(id) ?? id,
        labelsEvals: deps.labeller?.(id) ?? false,
      }) as unknown as AgentSpec,
  );
  return new JudgeSampleUseCase(
    new ListSamplePicksUseCase(
      {
        candidates: (since, target) => deps.store.sampleTasks(since, target),
        realRows: () => deps.store.realJudgeRows(),
      },
      parts.rubrics,
      { all: () => deps.profiles },
      parts.findAgent,
    ),
    { addResult: (r) => deps.store.addResult(r) },
    { realRows: () => deps.store.realJudgeRows() },
    parts.judgeItem,
    deps.clock,
    deps.ids,
    deps.parallel ?? 1,
  ).execute(
    new JudgeSampleCommand(
      asked.target,
      asked.since,
      asked.stale,
      asked.maxItems,
    ),
  );
}

/**
 * Starts a run as `start-eval-run` does, over one registry. A refusal comes back
 * as `{ error }`; `cancel` is `cancel-eval-run` asked by the run's starter.
 */
export function startRun(
  deps: RunnerDeps,
  asked: {
    target: string;
    createdBy: string;
    suite?: string;
    trials?: number;
    budgetUsd?: number;
    ref?: string;
  },
) {
  const parts = judging(deps);
  const { clock, createTask, cancelTask, awaitEvalTask, judgeItem } = parts;
  const registry = new EvalRunRegistry();
  const runs = new Map<string, EvalRun>();
  const evalRuns = {
    create: (run: EvalRun) => {
      runs.set(run.id, run);
      deps.store.createRun(run);
    },
    finish: (
      id: string,
      end: { status: string; costUsd: number; endedAt: string },
    ) => {
      runs.set(id, { ...(runs.get(id) as EvalRun), ...end });
      deps.store.finishRun(id, end);
    },
    addResult: (r: EvalResult) => deps.store.addResult(r),
    addWait: () => {},
    get: (id: string) => runs.get(id) ?? null,
  };
  const versions = {
    version: (dir: string) => deps.git.version(dir),
    changedFiles: (dir: string, base: string) =>
      deps.git.changedFiles(dir, base),
    casesAt: (ref: string, target: string) =>
      deps.casesAt?.(ref, target) ?? { error: "no ref here" },
  };
  let target = "";
  const runTrial = new RunTrialUseCase(
    evalRuns,
    { counts: (id, tree) => deps.store.taskCounts(id, tree) },
    {
      create: (req) => deps.workspaces.create(req),
      cleanup: (ws, workdir) => deps.workspaces.cleanup(ws, workdir),
      workdirOf: ({ thread }) =>
        deps.tasks.workdir(thread.slice("task:".length)),
    },
    versions,
    {
      run: async (command, cwd) => {
        const out = await deps.commands.run(target, command, cwd);
        if (!out.allowed) throw new Error("ran a command the gate refused");
        return { exitCode: out.exitCode, output: out.output };
      },
    },
    {
      decide: async ({ action }) => {
        const asked = action as unknown as { target: string; command: string };
        target = asked.target;
        const rule = deps.commands.refusal?.(asked.command) ?? null;
        return rule === null
          ? { decision: "allow" as const, rule: "eval_check" }
          : { decision: "deny" as const, rule };
      },
    },
    createTask,
    cancelTask,
    awaitEvalTask,
    judgeItem,
    registry,
    clock,
    deps.ids,
  );
  const useCase = new StartEvalRunUseCase(
    evalRuns,
    versions,
    { all: () => deps.cases() },
    { execute: () => ({ plugins: [], errors: [] }) },
    {
      pid: deps.proc?.pid ?? 10,
      host: deps.proc?.host ?? "here",
      alive: () => true,
      startedAt: () => null,
    },
    registry,
    runTrial,
    { execute: () => {} },
    clock,
    deps.ids,
    new ImmediateUnitOfWork(),
  );
  const cancel = new CancelEvalRunUseCase(evalRuns, registry, cancelTask);
  try {
    const { runId, done } = useCase.execute(
      new StartEvalRunCommand(
        asked.target,
        asked.createdBy,
        asked.suite,
        asked.trials,
        asked.budgetUsd,
        asked.ref,
      ),
    );
    return {
      runId,
      done,
      cancel: () =>
        cancel.execute(new CancelEvalRunCommand(runId, asked.createdBy)),
    };
  } catch (err) {
    if (!(err instanceof EvalRunRefusedError)) throw err;
    return { error: err.message };
  }
}
