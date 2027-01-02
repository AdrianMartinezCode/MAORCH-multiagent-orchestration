// The use cases of workflow runs (docs/plan/workflow-graphs/w4-engine.md).
// Nothing calls them yet: the agents' tool is W5. The engine's ports are built
// here over the core's use cases, so that a later slice only adds use cases.
import type { FindAgentPort } from "../../core/agent/ports/in/find-agent.port.ts";
import type { ListAgentsPort } from "../../core/agent/ports/in/list-agents.port.ts";
import type { ListTeamsPort } from "../../core/agent/ports/in/list-teams.port.ts";
import type { CheckApprovalGrantPort } from "../../core/approval/ports/in/check-approval-grant.port.ts";
import type { CheckTaskCreationPort } from "../../core/engine/check-task-creation/check-task-creation.port.ts";
import type { CheckAgentFolderPort } from "../../core/gate/ports/in/check-agent-folder.port.ts";
import type { AnnounceEndedThreadsPort } from "../../core/message/ports/in/announce-ended-threads.port.ts";
import type { FindMessagePort } from "../../core/message/ports/in/find-message.port.ts";
import type { GetThreadContextPort } from "../../core/message/ports/in/get-thread-context.port.ts";
import type { SendMessagePort } from "../../core/message/ports/in/send-message.port.ts";
import type { ThreadReader } from "../../core/message/ports/out/thread.reader.ts";
import type { AskQuestionsPort } from "../../core/question/ports/in/ask-questions.port.ts";
import type { FindQuestionPort } from "../../core/question/ports/in/find-question.port.ts";
import type { WithdrawQuestionPort } from "../../core/question/ports/in/withdraw-question.port.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { EventPublisher } from "../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import type { ApplyTaskChangesPort } from "../../core/task/ports/in/apply-task-changes.port.ts";
import type { CheckThreadEndedPort } from "../../core/task/ports/in/check-thread-ended.port.ts";
import type { CheckThreadQuietPort } from "../../core/task/ports/in/check-thread-quiet.port.ts";
import type { FindQuietQuestionPort } from "../../core/task/ports/in/find-quiet-question.port.ts";
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
import type { ListOpenedTasksPort } from "../../core/task/ports/in/list-opened-tasks.port.ts";
import type { ListTaskEventsOfTypePort } from "../../core/task/ports/in/list-task-events-of-type.port.ts";
import type { ResolveTaskWorkspacePort } from "../../core/task/ports/in/resolve-task-workspace.port.ts";
import type { WithdrawTaskQuestionPort } from "../../core/task/ports/in/withdraw-task-question.port.ts";
import type { TaskHoldReader } from "../../core/task/ports/out/task-hold.reader.ts";
import type { TurnReader } from "../../core/turn/ports/out/turn.reader.ts";
import { CoreAgentPowerReader } from "./adapters/out/core/core-agent-power.reader.ts";
import { CoreNewOwnerTaskGateway } from "./adapters/out/core/core-new-owner-task.gateway.ts";
import { CoreNodeTaskGateway } from "./adapters/out/core/core-node-task.gateway.ts";
import { CoreOwnerTaskReader } from "./adapters/out/core/core-owner-task.reader.ts";
import { CoreOwnerThreadGateway } from "./adapters/out/core/core-owner-thread.gateway.ts";
import { CoreRunContextReader } from "./adapters/out/core/core-run-context.reader.ts";
import { CoreRunStepGateway } from "./adapters/out/core/core-run-step.gateway.ts";
import { CoreShapePartsReader } from "./adapters/out/core/core-shape-parts.reader.ts";
import { CoreStepQuestionGateway } from "./adapters/out/core/core-step-question.gateway.ts";
import { DraftShapeRepository } from "./adapters/out/draft/draft-shape.repository.ts";
import { ZodShapeJsonGateway } from "./adapters/out/json/zod-shape-json.gateway.ts";
import { AdvanceOpenRunsUseCase } from "./commands/advance-open-runs/advance-open-runs.use-case.ts";
import { AdvanceRunUseCase } from "./commands/advance-run/advance-run.use-case.ts";
import { CancelRunUseCase } from "./commands/cancel-run/cancel-run.use-case.ts";
import { DecideNodeUseCase } from "./commands/decide-node/decide-node.use-case.ts";
import { DefineShapeUseCase } from "./commands/define-shape/define-shape.use-case.ts";
import { ExpireShapesUseCase } from "./commands/expire-shapes/expire-shapes.use-case.ts";
import { FinishNodeUseCase } from "./commands/finish-node/finish-node.use-case.ts";
import { ReviseRunUseCase } from "./commands/revise-run/revise-run.use-case.ts";
import { StartRunUseCase } from "./commands/start-run/start-run.use-case.ts";
import { RUN_APPROVAL_LIMIT_USD } from "./domain/model/run-money.ts";
import type { AdvanceOpenRunsPort } from "./ports/in/advance-open-runs.port.ts";
import type { AdvanceRunPort } from "./ports/in/advance-run.port.ts";
import type { CancelRunPort } from "./ports/in/cancel-run.port.ts";
import type { CountWorkflowUsePort } from "./ports/in/count-workflow-use.port.ts";
import type { DecideNodePort } from "./ports/in/decide-node.port.ts";
import type { FinishNodePort } from "./ports/in/finish-node.port.ts";
import type { GetRunPort } from "./ports/in/get-run.port.ts";
import type { ListRunsPort } from "./ports/in/list-runs.port.ts";
import type { ReadStepPort } from "./ports/in/read-step.port.ts";
import type { ReviseRunPort } from "./ports/in/revise-run.port.ts";
import type { StartConversationRunPort } from "./ports/in/start-conversation-run.port.ts";
import type { StartRunPort } from "./ports/in/start-run.port.ts";
import type { StartServerRunPort } from "./ports/in/start-server-run.port.ts";
import type { RunRepository } from "./ports/out/run.repository.ts";
import type { ShapeRepository } from "./ports/out/shape.repository.ts";
import { CheckShapeUseCase } from "./queries/check-shape/check-shape.use-case.ts";
import { CountWorkflowUseUseCase } from "./queries/count-workflow-use/count-workflow-use.use-case.ts";
import { GetRunUseCase } from "./queries/get-run/get-run.use-case.ts";
import { ListRunsUseCase } from "./queries/list-runs/list-runs.use-case.ts";
import { ReadStepUseCase } from "./queries/read-step/read-step.use-case.ts";

export type RunUseCases = {
  start: StartRunPort & StartServerRunPort & StartConversationRunPort;
  /** The tasks opened for a conversation, whose runs it may look at. */
  opened: ListOpenedTasksPort;
  cancel: CancelRunPort;
  finishNode: FinishNodePort;
  decideNode: DecideNodePort;
  advance: AdvanceRunPort;
  advanceOpen: AdvanceOpenRunsPort;
  list: ListRunsPort;
  countUse: CountWorkflowUsePort;
  get: GetRunPort;
  readStep: ReadStepPort;
  revise: ReviseRunPort;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    runs: RunUseCases;
  }
}

export type RunModuleDeps = {
  runs: RunRepository;
  shapes: ShapeRepository;
  findAgent: FindAgentPort;
  listAgents: ListAgentsPort;
  listTeams: ListTeamsPort;
  findTaskChain: FindTaskChainPort;
  findMessage: FindMessagePort;
  listOpenedTasks: ListOpenedTasksPort;
  listTaskEventsOfType: ListTaskEventsOfTypePort;
  checkTaskCreation: CheckTaskCreationPort;
  /** The repo a start in a conversation may name, and whether the agent may. */
  resolveTaskWorkspace: ResolveTaskWorkspacePort;
  checkAgentFolder: CheckAgentFolderPort;
  applyTaskChanges: ApplyTaskChangesPort;
  checkThreadQuiet: CheckThreadQuietPort;
  checkThreadEnded: CheckThreadEndedPort;
  checkApprovalGrant: CheckApprovalGrantPort;
  getThreadContext: GetThreadContextPort;
  sendMessage: SendMessagePort;
  threads: Pick<ThreadReader, "threadMessages">;
  turns: Pick<TurnReader, "lastAnswer">;
  announceEndedThreads: AnnounceEndedThreadsPort;
  events: EventPublisher | undefined;
  /** Over the store of the feature's tables and the core's. */
  unitOfWork: UnitOfWork;
  ids: IdGenerator;
  clock: Clock;
  /** The quiet questions of `human` steps. */
  askQuestions: AskQuestionsPort;
  findQuestion: FindQuestionPort;
  withdrawQuestion: WithdrawQuestionPort;
  findQuietQuestion: FindQuietQuestionPort;
  withdrawTaskQuestion: WithdrawTaskQuestionPort;
  /** The holds of the other features; a held task is not reminded. */
  otherHolds?: TaskHoldReader | undefined;
  /** A setting of the server; `RUN_APPROVAL_LIMIT_USD` when unset. */
  approvalLimitUsd?: number | undefined;
};

export function runModule(deps: RunModuleDeps): RunUseCases {
  const { runs, shapes, unitOfWork, ids, clock } = deps;
  const json = new ZodShapeJsonGateway();
  const parts = new CoreShapePartsReader(deps.listAgents, deps.listTeams);
  const check = new CheckShapeUseCase(shapes, parts);
  /** `define-shape` over a store that keeps nothing. */
  const draft = new DefineShapeUseCase(
    new DraftShapeRepository(shapes),
    json,
    check,
    unitOfWork,
    ids,
    clock,
  );
  const powers = new CoreAgentPowerReader(deps.findAgent);
  const ownerTasks = new CoreOwnerTaskReader(
    deps.findTaskChain,
    deps.getThreadContext,
    deps.checkApprovalGrant,
  );
  const nodeTasks = new CoreNodeTaskGateway(
    deps.checkTaskCreation,
    deps.applyTaskChanges,
    deps.announceEndedThreads,
    deps.findTaskChain,
    deps.listTaskEventsOfType,
    deps.getThreadContext,
    ids,
    deps.events,
    deps.otherHolds,
  );
  const ownerThreads = new CoreOwnerThreadGateway(
    deps.sendMessage,
    deps.threads,
    deps.turns,
    deps.checkThreadEnded,
    deps.checkThreadQuiet,
    deps.events,
  );
  const questions = new CoreStepQuestionGateway(
    deps.askQuestions,
    deps.findQuestion,
    deps.withdrawQuestion,
    deps.applyTaskChanges,
    deps.findQuietQuestion,
    deps.withdrawTaskQuestion,
    ids,
    deps.events,
  );
  const steps = new CoreRunStepGateway(
    runs,
    shapes,
    ownerTasks,
    nodeTasks,
    ownerThreads,
    unitOfWork,
    clock,
    questions,
    ids,
  );
  const advance = new AdvanceRunUseCase(steps, runs, nodeTasks);
  const context = new CoreRunContextReader(shapes, nodeTasks, questions);
  return {
    countUse: new CountWorkflowUseUseCase(runs, shapes),
    list: new ListRunsUseCase(runs, ownerTasks, context),
    get: new GetRunUseCase(runs, ownerTasks, context, json),
    readStep: new ReadStepUseCase(runs, ownerTasks),
    revise: new ReviseRunUseCase(
      steps,
      runs,
      shapes,
      parts,
      json,
      draft,
      ownerTasks,
      nodeTasks,
      powers,
      clock,
      deps.approvalLimitUsd ?? RUN_APPROVAL_LIMIT_USD,
    ),
    finishNode: new FinishNodeUseCase(steps, runs, nodeTasks),
    decideNode: new DecideNodeUseCase(steps, runs, json),
    advance,
    advanceOpen: new AdvanceOpenRunsUseCase(
      runs,
      advance,
      (line) => console.error(line),
      new ExpireShapesUseCase(shapes, unitOfWork, ownerTasks, runs),
    ),
    start: new StartRunUseCase(
      runs,
      steps,
      shapes,
      json,
      draft,
      check,
      ownerTasks,
      nodeTasks,
      powers,
      unitOfWork,
      ids,
      clock,
      deps.approvalLimitUsd,
      new CoreNewOwnerTaskGateway(
        deps.findMessage,
        deps.listOpenedTasks,
        deps.findAgent,
        deps.applyTaskChanges,
        ids,
        clock,
        deps.events,
        deps.resolveTaskWorkspace,
        deps.checkAgentFolder,
      ),
    ),
    opened: deps.listOpenedTasks,
    cancel: new CancelRunUseCase(
      runs,
      ownerTasks,
      nodeTasks,
      ownerThreads,
      unitOfWork,
      clock,
      questions,
    ),
  };
}
