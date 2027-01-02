// Suite runs and judging: the part of the evals module that starts tasks.
import { join } from "node:path";
import { defaultWorktreesDir } from "../../adapters/out/git/worktrees-dir.ts";
import type { FindAgentPort } from "../../core/agent/ports/in/find-agent.port.ts";
import type { ActionPolicy } from "../../core/gate/ports/out/action.policy.ts";
import type { SendMessagePort } from "../../core/message/ports/in/send-message.port.ts";
import type { PluginRoot } from "../../core/plugin/domain/model/plugin-root.ts";
import type { ListPluginsPort } from "../../core/plugin/ports/in/list-plugins.port.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { EventPublisher } from "../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import type { ApplyTaskChangesPort } from "../../core/task/ports/in/apply-task-changes.port.ts";
import type { CancelTaskPort } from "../../core/task/ports/in/cancel-task.port.ts";
import type { CreateTaskPort } from "../../core/task/ports/in/create-task.port.ts";
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
import type { WaitForTaskPort } from "../../core/task/ports/in/wait-for-task.port.ts";
import { FsCaseRepository } from "./adapters/out/fs/fs-case.repository.ts";
import { FsProfileRepository } from "./adapters/out/fs/fs-profile.repository.ts";
import { FsRubricRepository } from "./adapters/out/fs/fs-rubric.repository.ts";
import { GitEvalVersionGateway } from "./adapters/out/git/git-eval-version.gateway.ts";
import { GitTrialWorkspaceGateway } from "./adapters/out/git/git-trial-workspace.gateway.ts";
import { NodeRunProcessGateway } from "./adapters/out/process/node-run-process.gateway.ts";
import { ShellCheckCommandGateway } from "./adapters/out/process/shell-check-command.gateway.ts";
import { AwaitEvalTaskUseCase } from "./commands/await-eval-task/await-eval-task.use-case.ts";
import { CancelEvalRunUseCase } from "./commands/cancel-eval-run/cancel-eval-run.use-case.ts";
import { JudgeItemUseCase } from "./commands/judge-item/judge-item.use-case.ts";
import { JudgeSampleUseCase } from "./commands/judge-sample/judge-sample.use-case.ts";
import { JudgeWeekUseCase } from "./commands/judge-week/judge-week.use-case.ts";
import { RecoverEvalRunsUseCase } from "./commands/recover-eval-runs/recover-eval-runs.use-case.ts";
import { RunTrialUseCase } from "./commands/run-trial/run-trial.use-case.ts";
import { EvalRunRegistry } from "./commands/start-eval-run/eval-run.registry.ts";
import { StartEvalRunUseCase } from "./commands/start-eval-run/start-eval-run.use-case.ts";
import { TellRunEndUseCase } from "./commands/tell-run-end/tell-run-end.use-case.ts";
import { judgeParallel } from "./domain/model/judge-sample.ts";
import type { CancelEvalRunPort } from "./ports/in/cancel-eval-run.port.ts";
import type { CountLiveRunsPort } from "./ports/in/count-live-runs.port.ts";
import type { GetEvalItemPort } from "./ports/in/get-eval-item.port.ts";
import type { GetEvalRunPort } from "./ports/in/get-eval-run.port.ts";
import type { GetJudgingStatusPort } from "./ports/in/get-judging-status.port.ts";
import type { GetTaskTracePort } from "./ports/in/get-task-trace.port.ts";
import type { IsHeldOutPort } from "./ports/in/is-held-out.port.ts";
import type { JudgeSamplePort } from "./ports/in/judge-sample.port.ts";
import type { JudgeWeekPort } from "./ports/in/judge-week.port.ts";
import type { ListEvalRunsPort } from "./ports/in/list-eval-runs.port.ts";
import type { RecoverEvalRunsPort } from "./ports/in/recover-eval-runs.port.ts";
import type { StartEvalRunPort } from "./ports/in/start-eval-run.port.ts";
import type { EvalRunRepository } from "./ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "./ports/out/eval-task.reader.ts";
import type { JudgeTaskReader } from "./ports/out/judge-task.reader.ts";
import type { JudgeWeekRepository } from "./ports/out/judge-week.repository.ts";
import type { JudgedItemReader } from "./ports/out/judged-item.reader.ts";
import type { LabelRepository } from "./ports/out/label.repository.ts";
import type { LabelJobRepository } from "./ports/out/label-job.repository.ts";
import { CountLiveRunsUseCase } from "./queries/count-live-runs/count-live-runs.use-case.ts";
import { GetEvalItemUseCase } from "./queries/get-eval-item/get-eval-item.use-case.ts";
import { GetEvalRunUseCase } from "./queries/get-eval-run/get-eval-run.use-case.ts";
import { GetJudgingStatusUseCase } from "./queries/get-judging-status/get-judging-status.use-case.ts";
import { GetTaskTraceUseCase } from "./queries/get-task-trace/get-task-trace.use-case.ts";
import { IsHeldOutUseCase } from "./queries/is-held-out/is-held-out.use-case.ts";
import { ListEvalRunsUseCase } from "./queries/list-eval-runs/list-eval-runs.use-case.ts";
import { ListSamplePicksUseCase } from "./queries/list-sample-picks/list-sample-picks.use-case.ts";
import { ListWeekItemsUseCase } from "./queries/list-week-items/list-week-items.use-case.ts";

/** Suite runs: what their entry points and the server's start ask. */
export type EvalRunsUseCases = {
  startEvalRun: StartEvalRunPort;
  cancelEvalRun: CancelEvalRunPort;
  recoverEvalRuns: RecoverEvalRunsPort;
  countLiveRuns: CountLiveRunsPort;
  getEvalRun: GetEvalRunPort;
  listEvalRuns: ListEvalRunsPort;
  getTaskTrace: GetTaskTracePort;
};

/** The judge's item and the sample of real tasks. */
export type EvalJudgingUseCases = {
  getEvalItem: GetEvalItemPort;
  isHeldOut: IsHeldOutPort;
  judgeSample: JudgeSamplePort;
  /** One instance per process: its "already running" flag is in it. */
  judgeWeek: JudgeWeekPort;
  getJudgingStatus: GetJudgingStatusPort;
};

export type EvalRunsModuleDeps = {
  evalRuns: EvalRunRepository;
  evalTasks: EvalTaskReader;
  evalLabels: LabelRepository;
  judgedItems: JudgedItemReader;
  judgeTasks: JudgeTaskReader;
  judgeWeeks: JudgeWeekRepository;
  labelJobs: Pick<LabelJobRepository, "settings">;
  findAgent: FindAgentPort;
  listPlugins: ListPluginsPort;
  findTaskChain: FindTaskChainPort;
  createTask: CreateTaskPort;
  cancelTask: CancelTaskPort;
  waitForTask: WaitForTaskPort;
  applyTaskChanges: ApplyTaskChangesPort;
  sendMessage: SendMessagePort;
  gate: Pick<ActionPolicy, "decide">;
  unitOfWork: UnitOfWork;
  events?: EventPublisher | undefined;
  clock: Pick<Clock, "now">;
  ids: Pick<IdGenerator, "shortId">;
  projectRoot: PluginRoot;
  agentsDir: string;
  /** The folder of the agents' instance worktrees when it is not the default. */
  worktreesDir?: string | undefined;
  /** Turns the server runs at once; the judge sample uses no more (ADR 0168 §7). */
  parallel?: number | undefined;
};

/** The use cases of runs and judging, over the one registry of this process. */
export function evalRunsModule(deps: EvalRunsModuleDeps): {
  runs: EvalRunsUseCases;
  judging: EvalJudgingUseCases;
} {
  const { evalRuns, evalTasks, judgedItems, findAgent, clock, ids } = deps;
  const { findTaskChain, createTask, cancelTask, projectRoot, parallel } = deps;
  const { serverRoot, definitionsDir } = projectRoot;
  const registry = new EvalRunRegistry();
  const runProcess = new NodeRunProcessGateway();
  const versions = new GitEvalVersionGateway(definitionsDir);
  const rubrics = new FsRubricRepository(definitionsDir);
  const getEvalItem = new GetEvalItemUseCase(
    findTaskChain,
    evalTasks,
    rubrics,
    findAgent,
  );
  const isHeldOut = new IsHeldOutUseCase(findTaskChain, evalRuns);
  const awaitEvalTask = new AwaitEvalTaskUseCase(
    deps.waitForTask,
    cancelTask,
    clock,
  );
  const judgeItem = new JudgeItemUseCase(
    rubrics,
    findAgent,
    judgedItems,
    getEvalItem,
    createTask,
    awaitEvalTask,
    deps.judgeTasks,
  );
  const runTrial = new RunTrialUseCase(
    evalRuns,
    evalTasks,
    new GitTrialWorkspaceGateway(
      join(serverRoot, "data", "evals", "workspaces"),
      join(definitionsDir, "evals", "fixtures"),
      deps.worktreesDir ?? defaultWorktreesDir(deps.agentsDir),
    ),
    versions,
    new ShellCheckCommandGateway(),
    deps.gate,
    createTask,
    cancelTask,
    awaitEvalTask,
    judgeItem,
    registry,
    clock,
    ids,
  );
  const tellRunEnd = new TellRunEndUseCase(
    evalRuns,
    deps.applyTaskChanges,
    deps.sendMessage,
    deps.unitOfWork,
    deps.events ?? { publish: () => {} },
  );
  const listSamplePicks = new ListSamplePicksUseCase(
    judgedItems,
    rubrics,
    new FsProfileRepository(deps.agentsDir),
    findAgent,
  );
  const listWeekItems = new ListWeekItemsUseCase(
    listSamplePicks,
    judgedItems,
    rubrics,
  );
  return {
    runs: {
      startEvalRun: new StartEvalRunUseCase(
        evalRuns,
        versions,
        new FsCaseRepository(projectRoot),
        deps.listPlugins,
        runProcess,
        registry,
        runTrial,
        tellRunEnd,
        clock,
        ids,
        deps.unitOfWork,
      ),
      cancelEvalRun: new CancelEvalRunUseCase(evalRuns, registry, cancelTask),
      recoverEvalRuns: new RecoverEvalRunsUseCase(
        evalRuns,
        runProcess,
        registry,
        tellRunEnd,
        clock,
      ),
      countLiveRuns: new CountLiveRunsUseCase(evalRuns, runProcess),
      getEvalRun: new GetEvalRunUseCase(evalRuns, deps.evalLabels, judgedItems),
      listEvalRuns: new ListEvalRunsUseCase(evalRuns),
      getTaskTrace: new GetTaskTraceUseCase(
        findTaskChain,
        evalTasks,
        isHeldOut,
      ),
    },
    judging: {
      getEvalItem,
      isHeldOut,
      judgeSample: new JudgeSampleUseCase(
        listSamplePicks,
        evalRuns,
        judgedItems,
        judgeItem,
        clock,
        ids,
        judgeParallel(parallel),
      ),
      judgeWeek: new JudgeWeekUseCase(
        deps.labelJobs,
        deps.judgeWeeks,
        deps.judgeTasks,
        listWeekItems,
        judgedItems,
        judgeItem,
        evalRuns,
        clock,
        ids,
      ),
      getJudgingStatus: new GetJudgingStatusUseCase(
        deps.labelJobs,
        deps.judgeWeeks,
        listWeekItems,
        clock,
      ),
    },
  };
}
