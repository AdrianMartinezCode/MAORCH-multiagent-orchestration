// Labels and labelling: the part of the evals module that keeps what a person
// and the labeller say about the judged items.
import { GitWorkspaceGateway } from "../../adapters/out/git/git-workspace.gateway.ts";
import type { FindAgentPort } from "../../core/agent/ports/in/find-agent.port.ts";
import type { AnnounceEndedThreadsPort } from "../../core/message/ports/in/announce-ended-threads.port.ts";
import type { PluginRoot } from "../../core/plugin/domain/model/plugin-root.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { EventPublisher } from "../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import type { ApplyTaskChangesPort } from "../../core/task/ports/in/apply-task-changes.port.ts";
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
import type { ListSubtasksPort } from "../../core/task/ports/in/list-subtasks.port.ts";
import { FsRubricRepository } from "./adapters/out/fs/fs-rubric.repository.ts";
import { GitAgentWorktreeGateway } from "./adapters/out/git/git-agent-worktree.gateway.ts";
import { ChangeLabellingSettingsUseCase } from "./commands/change-labelling-settings/change-labelling-settings.use-case.ts";
import { DispatchLabellingUseCase } from "./commands/dispatch-labelling/dispatch-labelling.use-case.ts";
import { LabelItemUseCase } from "./commands/label-item/label-item.use-case.ts";
import { RecordLabelUseCase } from "./commands/record-label/record-label.use-case.ts";
import { StartLabellingTaskUseCase } from "./commands/start-labelling-task/start-labelling-task.use-case.ts";
import { SubmitLabelUseCase } from "./commands/submit-label/submit-label.use-case.ts";
import type { ChangeLabellingSettingsPort } from "./ports/in/change-labelling-settings.port.ts";
import type { CheckLabelAnswerPort } from "./ports/in/check-label-answer.port.ts";
import type { CountLabelQueuePort } from "./ports/in/count-label-queue.port.ts";
import type { DispatchLabellingPort } from "./ports/in/dispatch-labelling.port.ts";
import type { GetCalibrationPort } from "./ports/in/get-calibration.port.ts";
import type { GetEvalItemPort } from "./ports/in/get-eval-item.port.ts";
import type { GetJudgingStatusPort } from "./ports/in/get-judging-status.port.ts";
import type { GetLabelItemPort } from "./ports/in/get-label-item.port.ts";
import type { GetLabelQueueSummaryPort } from "./ports/in/get-label-queue-summary.port.ts";
import type { IsHeldOutPort } from "./ports/in/is-held-out.port.ts";
import type { LabelItemPort } from "./ports/in/label-item.port.ts";
import type { ListLabelQueuePort } from "./ports/in/list-label-queue.port.ts";
import type { ListLabellingItemsPort } from "./ports/in/list-labelling-items.port.ts";
import type { RecordLabelPort } from "./ports/in/record-label.port.ts";
import type { SubmitLabelPort } from "./ports/in/submit-label.port.ts";
import type { EvalTaskReader } from "./ports/out/eval-task.reader.ts";
import type { JudgedItemReader } from "./ports/out/judged-item.reader.ts";
import type { LabelRepository } from "./ports/out/label.repository.ts";
import type { LabelJobRepository } from "./ports/out/label-job.repository.ts";
import { CheckLabelAnswerUseCase } from "./queries/check-label-answer/check-label-answer.use-case.ts";
import { CountLabelQueueUseCase } from "./queries/count-label-queue/count-label-queue.use-case.ts";
import { GetCalibrationUseCase } from "./queries/get-calibration/get-calibration.use-case.ts";
import { GetLabelItemUseCase } from "./queries/get-label-item/get-label-item.use-case.ts";
import { GetLabelQueueSummaryUseCase } from "./queries/get-label-queue-summary/get-label-queue-summary.use-case.ts";
import { GetTaskLabelItemUseCase } from "./queries/get-task-label-item/get-task-label-item.use-case.ts";
import { ListLabelQueueUseCase } from "./queries/list-label-queue/list-label-queue.use-case.ts";
import { ListLabellingItemsUseCase } from "./queries/list-labelling-items/list-labelling-items.use-case.ts";
import { ListTasksUnderUseCase } from "./queries/list-tasks-under/list-tasks-under.use-case.ts";

/** What labels offer their entry points. */
export type LabelUseCases = {
  recordLabel: RecordLabelPort;
  getLabelItem: GetLabelItemPort;
  checkLabelAnswer: CheckLabelAnswerPort;
  submitLabel: SubmitLabelPort;
  listLabelQueue: ListLabelQueuePort;
  countLabelQueue: CountLabelQueuePort;
  getLabelQueueSummary: GetLabelQueueSummaryPort;
  getCalibration: GetCalibrationPort;
};

/** What automatic labelling offers its entry points and its timer. */
export type LabellingUseCases = {
  listLabellingItems: ListLabellingItemsPort;
  labelItem: LabelItemPort;
  dispatchLabelling: DispatchLabellingPort;
  changeLabellingSettings: ChangeLabellingSettingsPort;
};

export type EvalLabelsModuleDeps = {
  evalLabels: LabelRepository;
  labelJobs: LabelJobRepository;
  judgedItems: JudgedItemReader;
  evalTasks: EvalTaskReader;
  findAgent: FindAgentPort;
  listSubtasks: ListSubtasksPort;
  findTaskChain: FindTaskChainPort;
  applyTaskChanges: ApplyTaskChangesPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  unitOfWork: UnitOfWork;
  ids: Pick<IdGenerator, "uuid" | "taskId">;
  clock: Pick<Clock, "now">;
  events?: EventPublisher | undefined;
  projectRoot: PluginRoot;
};

/**
 * The use cases of labels and labelling; `getEvalItem`, `isHeldOut` and
 * `getJudgingStatus` are the runs part's.
 */
export function evalLabelsModule(
  deps: EvalLabelsModuleDeps,
  getEvalItem: GetEvalItemPort,
  isHeldOut: IsHeldOutPort,
  getJudgingStatus: GetJudgingStatusPort,
): { labels: LabelUseCases; labelling: LabellingUseCases } {
  const { evalLabels, labelJobs, judgedItems, evalTasks } = deps;
  const { findAgent, listSubtasks, findTaskChain, applyTaskChanges } = deps;
  const { unitOfWork, ids, clock, projectRoot } = deps;
  const events = deps.events ?? { publish: () => {} };
  const rubrics = new FsRubricRepository(projectRoot.definitionsDir);
  const worktrees = new GitAgentWorktreeGateway();
  const getTaskLabelItem = new GetTaskLabelItemUseCase(
    findTaskChain,
    getEvalItem,
    isHeldOut,
  );
  const listTasksUnder = new ListTasksUnderUseCase(listSubtasks, findAgent);
  const checkLabelAnswer = new CheckLabelAnswerUseCase(
    getTaskLabelItem,
    labelJobs,
    listTasksUnder,
    findTaskChain,
    evalTasks,
  );
  const listLabellingItems = new ListLabellingItemsUseCase(
    evalLabels,
    judgedItems,
    labelJobs,
    rubrics,
    evalTasks,
    findTaskChain,
    isHeldOut,
    findAgent,
    clock,
    getJudgingStatus,
  );
  const startLabellingTask = new StartLabellingTaskUseCase(
    findAgent,
    findTaskChain,
    new GitWorkspaceGateway(),
    worktrees,
    projectRoot,
    labelJobs,
    applyTaskChanges,
    ids,
    unitOfWork,
    events,
    clock,
  );
  return {
    labels: {
      recordLabel: new RecordLabelUseCase(
        evalLabels,
        rubrics,
        evalTasks,
        ids,
        clock,
      ),
      getLabelItem: new GetLabelItemUseCase(
        getTaskLabelItem,
        listTasksUnder,
        findTaskChain,
        findAgent,
        evalTasks,
        isHeldOut,
        worktrees,
      ),
      checkLabelAnswer,
      submitLabel: new SubmitLabelUseCase(
        checkLabelAnswer,
        evalLabels,
        labelJobs,
        ids,
        unitOfWork,
        clock,
      ),
      listLabelQueue: new ListLabelQueueUseCase(
        evalLabels,
        judgedItems,
        evalTasks,
      ),
      countLabelQueue: new CountLabelQueueUseCase(evalLabels, judgedItems),
      getLabelQueueSummary: new GetLabelQueueSummaryUseCase(
        evalLabels,
        judgedItems,
        evalTasks,
        isHeldOut,
      ),
      getCalibration: new GetCalibrationUseCase(evalLabels, judgedItems),
    },
    labelling: {
      listLabellingItems,
      labelItem: new LabelItemUseCase(
        findAgent,
        getEvalItem,
        isHeldOut,
        labelJobs,
        listLabellingItems,
        startLabellingTask,
      ),
      dispatchLabelling: new DispatchLabellingUseCase(
        labelJobs,
        evalLabels,
        rubrics,
        findTaskChain,
        findAgent,
        startLabellingTask,
        listLabellingItems,
        applyTaskChanges,
        deps.announceEndedThreads,
        unitOfWork,
      ),
      changeLabellingSettings: new ChangeLabellingSettingsUseCase(labelJobs),
    },
  };
}
