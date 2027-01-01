// Evals (ADR 0162) as a feature module (ADR 0128).
import { join } from "node:path";
import { defaultWorktreesDir } from "../../adapters/out/claude/instances.ts";
import { SqliteDecisionReader } from "../../adapters/out/sqlite/sqlite-decision.reader.ts";
import { restart } from "../../adapters/out/system/self-update.ts";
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
import { defineFeature } from "../adapter-types.ts";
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
import { RecoverEvalRunsUseCase } from "./commands/recover-eval-runs/recover-eval-runs.use-case.ts";
import { RunTrialUseCase } from "./commands/run-trial/run-trial.use-case.ts";
import { EvalRunRegistry } from "./commands/start-eval-run/eval-run.registry.ts";
import { StartEvalRunUseCase } from "./commands/start-eval-run/start-eval-run.use-case.ts";
import { TellRunEndUseCase } from "./commands/tell-run-end/tell-run-end.use-case.ts";
import type { CancelEvalRunPort } from "./ports/in/cancel-eval-run.port.ts";
import type { CountLiveRunsPort } from "./ports/in/count-live-runs.port.ts";
import type { GetEvalItemPort } from "./ports/in/get-eval-item.port.ts";
import type { GetEvalRunPort } from "./ports/in/get-eval-run.port.ts";
import type { GetTaskTracePort } from "./ports/in/get-task-trace.port.ts";
import type { JudgeSamplePort } from "./ports/in/judge-sample.port.ts";
import type { ListEvalRunsPort } from "./ports/in/list-eval-runs.port.ts";
import type { RecoverEvalRunsPort } from "./ports/in/recover-eval-runs.port.ts";
import type { StartEvalRunPort } from "./ports/in/start-eval-run.port.ts";
import type { EvalRunRepository } from "./ports/out/eval-run.repository.ts";
import type { EvalTaskReader } from "./ports/out/eval-task.reader.ts";
import type { JudgedItemReader } from "./ports/out/judged-item.reader.ts";
import type { LabelRepository } from "./ports/out/label.repository.ts";
import { CountLiveRunsUseCase } from "./queries/count-live-runs/count-live-runs.use-case.ts";
import { GetEvalItemUseCase } from "./queries/get-eval-item/get-eval-item.use-case.ts";
import { GetEvalRunUseCase } from "./queries/get-eval-run/get-eval-run.use-case.ts";
import { GetTaskTraceUseCase } from "./queries/get-task-trace/get-task-trace.use-case.ts";
import { ListEvalRunsUseCase } from "./queries/list-eval-runs/list-eval-runs.use-case.ts";
import { EVALS_CLI } from "./adapters/in/cli/cli.ts";
import { evalsRoutes } from "./adapters/in/http/route.ts";
import { GET_EVAL_ITEM } from "./adapters/in/mcp/item-tool.ts";
import {
  GET_LABEL_ITEM,
  SUBMIT_LABEL,
  setLabelDeps,
} from "./adapters/in/mcp/label-tools.ts";
import { EVALS_EXTERNAL } from "./adapters/in/mcp/mcp.ts";
import { REPORT_BEHAVIOUR, setReportDeps } from "./adapters/in/mcp/reports.ts";
import {
  CANCEL_EVAL_RUN,
  RUN_EVAL,
  runStarterFor,
  setRunStarter,
  tellLostRuns,
} from "./adapters/in/mcp/run-tool.ts";
import { EVALS_TEAM_TOOLS } from "./adapters/in/mcp/team-tools.ts";
import {
  interruptDeadRuns,
  liveRunsHold,
} from "./adapters/in/server/recover.ts";
import { startLabelling } from "./adapters/in/timer/labelling.ts";
import { startSignalCheck } from "./adapters/in/timer/signal-check.ts";
import {
  EVALS_MIGRATION,
  EVALS_MIGRATION_V21,
  EVALS_MIGRATION_V22,
  EVALS_MIGRATION_V24,
  EVALS_MIGRATION_V27,
  EVALS_MIGRATION_V28,
} from "./adapters/out/sqlite/migration.ts";
import {
  SqliteEvals,
  sqliteEvalsRepository,
} from "./adapters/out/sqlite/sqlite.ts";
import { setServerParallel } from "./adapters/out/system/service.ts";
import { EVALS_TOOLS } from "./app/check-action.ts";
import {
  EVAL_PROFILE,
  EVAL_PROFILE_TEAM,
  evalsFacts,
  JUDGES_EVALS,
  judgesEvals,
  LABELS_EVALS,
  labelsEvals,
  RUNS_EVALS,
} from "./app/field.ts";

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
  judgeSample: JudgeSamplePort;
};

/** What evals offers its entry points, part by part. */
export type EvalsUseCases = {
  runs: EvalRunsUseCases;
  judging: EvalJudgingUseCases;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    evals: EvalsUseCases;
  }
}

export type EvalsModuleDeps = {
  evalRuns: EvalRunRepository;
  evalTasks: EvalTaskReader;
  evalLabels: LabelRepository;
  judgedItems: JudgedItemReader;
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

/** Judge tasks at once when no server says; the default of `serve --parallel`. */
const DEFAULT_JUDGE_PARALLEL = 4;

/** The use cases of runs and judging, over the one registry of this process. */
function runsAndJudging(deps: EvalsModuleDeps): EvalsUseCases {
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
      getEvalRun: new GetEvalRunUseCase(
        evalRuns,
        deps.evalLabels,
        judgedItems,
      ),
      listEvalRuns: new ListEvalRunsUseCase(evalRuns),
      getTaskTrace: new GetTaskTraceUseCase(findTaskChain, evalTasks, evalRuns),
    },
    judging: {
      getEvalItem,
      judgeSample: new JudgeSampleUseCase(
        judgedItems,
        evalRuns,
        judgeItem,
        rubrics,
        new FsProfileRepository(deps.agentsDir),
        findAgent,
        clock,
        ids,
        parallel !== undefined && Number.isInteger(parallel) && parallel >= 1
          ? parallel
          : DEFAULT_JUDGE_PARALLEL,
      ),
    },
  };
}

/** Evals' use cases, built once per process. */
export function evalsModule(deps: EvalsModuleDeps): EvalsUseCases {
  return runsAndJudging(deps);
}

export const evals = defineFeature({
  id: "evals",
  tools: [
    ...EVALS_TOOLS,
    GET_EVAL_ITEM,
    ...EVALS_TEAM_TOOLS,
    RUN_EVAL,
    CANCEL_EVAL_RUN,
    REPORT_BEHAVIOUR,
    GET_LABEL_ITEM,
    SUBMIT_LABEL,
  ],
  // The judge reads its item in its task input and answers in text (ADR 0162 §5).
  toolless: judgesEvals,
  // Notes would change the labeller's verdicts over time; it keeps its two tools.
  memoryless: labelsEvals,
  frontmatter: [EVAL_PROFILE, JUDGES_EVALS, RUNS_EVALS, LABELS_EVALS],
  facts: evalsFacts,
  factNames: ["judges_evals", "runs_evals", "labels_evals"],
  teamFrontmatter: [EVAL_PROFILE_TEAM],
  migrations: [
    EVALS_MIGRATION,
    EVALS_MIGRATION_V21,
    EVALS_MIGRATION_V22,
    EVALS_MIGRATION_V24,
    EVALS_MIGRATION_V27,
    EVALS_MIGRATION_V28,
  ],
  stores: (db) => {
    const decisions = new SqliteDecisionReader(db);
    return {
      ...sqliteEvalsRepository(db, decisions),
      evals: new SqliteEvals(db, decisions),
    };
  },
  external: EVALS_EXTERNAL,
  routes: evalsRoutes,
  cli: [EVALS_CLI],
  // A task whose run is still going waits for its end (ADR 0198).
  holdsTask: (store, task) => store.evalRuns.waits(task.thread).length > 0,
  onStart(deps) {
    interruptDeadRuns(deps);
    // A restart asked for waits for the runs this server works on (ADR 0091).
    restart.holdWhile(() => liveRunsHold(deps));
    // The agents that started a run the last server did not finish hear of it.
    tellLostRuns(deps);
    // `run_eval` starts runs from a turn, which has no task service of its own.
    setRunStarter(runStarterFor(deps));
    // `report_behaviour` and `close_report` start investigations and tell reporters the same way.
    setReportDeps(deps);
    // `submit_label` writes a label and ends its job in one transaction of the server's store.
    setLabelDeps(deps);
    // The daily signal check opens reports for what the scorecards and runs show (ADR 0173 §8).
    startSignalCheck(deps);
    // Automatic labelling: a tick now and every 5 minutes; off until switched on.
    startLabelling(deps);
    // The judge sample runs no more judge tasks at once than the server runs turns (ADR 0168 §7).
    setServerParallel(deps.parallel);
  },
});
