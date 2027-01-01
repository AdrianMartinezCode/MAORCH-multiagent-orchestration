// Feedback on task results (ADR 0126) as a feature module (ADR 0128).

import type { FindAgentPort } from "../../core/agent/ports/in/find-agent.port.ts";
import type { ListAgentSpecsPort } from "../../core/agent/ports/in/list-agent-specs.port.ts";
import type { GrantApprovalPort } from "../../core/approval/ports/in/grant-approval.port.ts";
import type { ListPendingApprovalsPort } from "../../core/approval/ports/in/list-pending-approvals.port.ts";
import type { Clock } from "../../core/shared/clock.ts";
import type { UnitOfWork } from "../../core/shared/unit-of-work.ts";
import type { CancelTaskPort } from "../../core/task/ports/in/cancel-task.port.ts";
import type { ChargeTaskPort } from "../../core/task/ports/in/charge-task.port.ts";
import type { CreateTaskPort } from "../../core/task/ports/in/create-task.port.ts";
import type { FindTaskChainPort } from "../../core/task/ports/in/find-task-chain.port.ts";
import type { FindThreadTaskPort } from "../../core/task/ports/in/find-thread-task.port.ts";
import type { GetTaskPort } from "../../core/task/ports/in/get-task.port.ts";
import type { ListLatestTaskEventsPort } from "../../core/task/ports/in/list-latest-task-events.port.ts";
import type { ListSubtasksPort } from "../../core/task/ports/in/list-subtasks.port.ts";
import type { RecordTaskEventPort } from "../../core/task/ports/in/record-task-event.port.ts";
import { defineFeature } from "../adapter-types.ts";
import type { ForgetNotePort } from "../memory/ports/in/forget-note.port.ts";
import type { ListScopeTopicsPort } from "../memory/ports/in/list-scope-topics.port.ts";
import type { RememberNotePort } from "../memory/ports/in/remember-note.port.ts";
import { FEEDBACK_CLI } from "./adapters/in/cli/feedback.commands.ts";
import { feedbackRoutes } from "./adapters/in/http/feedback.routes.ts";
import { FEEDBACK_EXTERNAL } from "./adapters/in/mcp/feedback.tools.ts";
import { FEEDBACK_TOOLS } from "./adapters/in/turn/feedback.tools.ts";
import { noteReviewStep } from "./adapters/in/turn/note-review.step.ts";
import { GIVE_FEEDBACK } from "./adapters/in/turn/rate-task.tool.ts";
import {
  FEEDBACK_MIGRATION,
  FEEDBACK_MIGRATION_V25,
  FEEDBACK_MIGRATION_V26,
} from "./adapters/out/sqlite/migration.ts";
import { SqliteFeedbackRepository } from "./adapters/out/sqlite/sqlite-feedback.repository.ts";
import { SqliteReactionReadRepository } from "./adapters/out/sqlite/sqlite-reaction-read.repository.ts";
import { SqliteReactionSettingsRepository } from "./adapters/out/sqlite/sqlite-reaction-settings.repository.ts";
import { AmendMemoryUseCase } from "./commands/amend-memory/amend-memory.use-case.ts";
import { ChangeReactionSettingsUseCase } from "./commands/change-reaction-settings/change-reaction-settings.use-case.ts";
import { ConfirmReactionUseCase } from "./commands/confirm-reaction/confirm-reaction.use-case.ts";
import { GiveFeedbackUseCase } from "./commands/give-feedback/give-feedback.use-case.ts";
import { RateSubtaskUseCase } from "./commands/rate-subtask/rate-subtask.use-case.ts";
import { ReadReactionsUseCase } from "./commands/read-reactions/read-reactions.use-case.ts";
import { RecordReactionUseCase } from "./commands/record-reaction/record-reaction.use-case.ts";
import { ResolveFeedbackUseCase } from "./commands/resolve-feedback/resolve-feedback.use-case.ts";
import { NoteReviewRegistry } from "./commands/review-note/note-review.registry.ts";
import { ReviewNoteUseCase } from "./commands/review-note/review-note.use-case.ts";
import {
  feedbackFacts,
  HANDLES_FEEDBACK,
} from "./domain/model/handles-feedback.ts";
import type { AmendMemoryPort } from "./ports/in/amend-memory.port.ts";
import type { ChangeReactionSettingsPort } from "./ports/in/change-reaction-settings.port.ts";
import type { ConfirmReactionPort } from "./ports/in/confirm-reaction.port.ts";
import type { FindTaskFeedbackPort } from "./ports/in/find-task-feedback.port.ts";
import type { FindTriagedFeedbackPort } from "./ports/in/find-triaged-feedback.port.ts";
import type { GetFeedbackPort } from "./ports/in/get-feedback.port.ts";
import type { GetFeedbackDetailsPort } from "./ports/in/get-feedback-details.port.ts";
import type { GetReactionSettingsPort } from "./ports/in/get-reaction-settings.port.ts";
import type { GiveFeedbackPort } from "./ports/in/give-feedback.port.ts";
import type { ListFeedbackPort } from "./ports/in/list-feedback.port.ts";
import type { RateSubtaskPort } from "./ports/in/rate-subtask.port.ts";
import type { ReadReactionsPort } from "./ports/in/read-reactions.port.ts";
import type { RecordReactionPort } from "./ports/in/record-reaction.port.ts";
import type { ResolveFeedbackPort } from "./ports/in/resolve-feedback.port.ts";
import type { ReviewNotePort } from "./ports/in/review-note.port.ts";
import type { FeedbackRepository } from "./ports/out/feedback.repository.ts";
import type { NoteReviewerGateway } from "./ports/out/note-reviewer.gateway.ts";
import type { ReactionReadRepository } from "./ports/out/reaction-read.repository.ts";
import type { ReactionReaderGateway } from "./ports/out/reaction-reader.gateway.ts";
import type { ReactionSettingsRepository } from "./ports/out/reaction-settings.repository.ts";
import { FindTaskFeedbackUseCase } from "./queries/find-task-feedback/find-task-feedback.use-case.ts";
import { FindTriagedFeedbackUseCase } from "./queries/find-triaged-feedback/find-triaged-feedback.use-case.ts";
import { GetFeedbackUseCase } from "./queries/get-feedback/get-feedback.use-case.ts";
import { GetFeedbackDetailsUseCase } from "./queries/get-feedback-details/get-feedback-details.use-case.ts";
import { GetReactionSettingsUseCase } from "./queries/get-reaction-settings/get-reaction-settings.use-case.ts";
import { ListFeedbackUseCase } from "./queries/list-feedback/list-feedback.use-case.ts";
import { ViewFeedbackUseCase } from "./queries/view-feedback/view-feedback.use-case.ts";

/** What feedback offers its entry points. */
export type FeedbackUseCases = {
  giveFeedback: GiveFeedbackPort;
  rateSubtask: RateSubtaskPort;
  recordReaction: RecordReactionPort;
  confirmReaction: ConfirmReactionPort;
  /** None without a reader: only a started server reads reactions. */
  readReactions: ReadReactionsPort | undefined;
  reviewNote: ReviewNotePort;
  amendMemory: AmendMemoryPort;
  resolveFeedback: ResolveFeedbackPort;
  changeReactionSettings: ChangeReactionSettingsPort;
  listFeedback: ListFeedbackPort;
  getFeedback: GetFeedbackPort;
  getFeedbackDetails: GetFeedbackDetailsPort;
  findTriagedFeedback: FindTriagedFeedbackPort;
  findTaskFeedback: FindTaskFeedbackPort;
  getReactionSettings: GetReactionSettingsPort;
};

declare module "../types.ts" {
  interface FeatureUseCases {
    feedback: FeedbackUseCases;
  }
}

export type FeedbackModuleDeps = {
  feedback: FeedbackRepository;
  reactionSettings: ReactionSettingsRepository;
  reactionReads: ReactionReadRepository;
  getTask: GetTaskPort;
  createTask: CreateTaskPort;
  cancelTask: CancelTaskPort;
  chargeTask: ChargeTaskPort;
  findTaskChain: FindTaskChainPort;
  findThreadTask: FindThreadTaskPort;
  listSubtasks: ListSubtasksPort;
  listLatestTaskEvents: ListLatestTaskEventsPort;
  recordTaskEvent: RecordTaskEventPort;
  listPendingApprovals: ListPendingApprovalsPort;
  grantApproval: GrantApprovalPort;
  findAgent: FindAgentPort;
  listAgentSpecs: ListAgentSpecsPort;
  rememberNote: RememberNotePort;
  forgetNote: ForgetNotePort;
  listScopeTopics: ListScopeTopicsPort;
  unitOfWork: UnitOfWork;
  clock: Pick<Clock, "now">;
  /** The two that reach the `claude` command: a started server gives them. */
  reactionReader?: ReactionReaderGateway | undefined;
  noteReviewer?: NoteReviewerGateway | undefined;
};

/** Feedback's use cases, built once per process. */
export function feedbackModule(deps: FeedbackModuleDeps): FeedbackUseCases {
  const { feedback, findTaskChain, recordTaskEvent, unitOfWork, clock } = deps;
  const { reactionSettings, reactionReads, getTask, findAgent } = deps;
  const viewFeedback = new ViewFeedbackUseCase(findTaskChain);
  const giveFeedback = new GiveFeedbackUseCase(
    feedback,
    getTask,
    findTaskChain,
    deps.listAgentSpecs,
    deps.createTask,
    recordTaskEvent,
    unitOfWork,
    viewFeedback,
    deps.cancelTask,
  );
  const recordReaction = new RecordReactionUseCase(
    feedback,
    getTask,
    recordTaskEvent,
    unitOfWork,
  );
  return {
    giveFeedback,
    rateSubtask: new RateSubtaskUseCase(
      feedback,
      findTaskChain,
      recordTaskEvent,
      unitOfWork,
    ),
    recordReaction,
    confirmReaction: new ConfirmReactionUseCase(feedback, giveFeedback),
    readReactions:
      deps.reactionReader &&
      new ReadReactionsUseCase(
        reactionSettings,
        reactionReads,
        getTask,
        deps.reactionReader,
        recordReaction,
        clock,
        (line) => process.stderr.write(`${line}\n`),
      ),
    reviewNote: new ReviewNoteUseCase(
      feedback,
      deps.listPendingApprovals,
      deps.grantApproval,
      findAgent,
      deps.findThreadTask,
      findTaskChain,
      deps.chargeTask,
      deps.listScopeTopics,
      deps.noteReviewer,
      unitOfWork,
      clock,
      new NoteReviewRegistry(),
    ),
    amendMemory: new AmendMemoryUseCase(
      feedback,
      findAgent,
      findTaskChain,
      deps.rememberNote,
      deps.forgetNote,
      clock,
    ),
    resolveFeedback: new ResolveFeedbackUseCase(
      feedback,
      findTaskChain,
      recordTaskEvent,
      unitOfWork,
      clock,
    ),
    changeReactionSettings: new ChangeReactionSettingsUseCase(reactionSettings),
    listFeedback: new ListFeedbackUseCase(feedback, viewFeedback),
    getFeedback: new GetFeedbackUseCase(feedback, viewFeedback),
    getFeedbackDetails: new GetFeedbackDetailsUseCase(
      feedback,
      findTaskChain,
      deps.listLatestTaskEvents,
      deps.listSubtasks,
      findAgent,
      deps.findThreadTask,
      deps.listScopeTopics,
      viewFeedback,
    ),
    findTriagedFeedback: new FindTriagedFeedbackUseCase(feedback),
    findTaskFeedback: new FindTaskFeedbackUseCase(
      feedback,
      findTaskChain,
      viewFeedback,
    ),
    getReactionSettings: new GetReactionSettingsUseCase(
      reactionSettings,
      reactionReads,
      clock,
    ),
  };
}

export const feedback = defineFeature({
  id: "feedback",
  tools: [...FEEDBACK_TOOLS, GIVE_FEEDBACK],
  frontmatter: [HANDLES_FEEDBACK],
  facts: feedbackFacts,
  factNames: ["handles_feedback"],
  migrations: [
    FEEDBACK_MIGRATION,
    FEEDBACK_MIGRATION_V25,
    FEEDBACK_MIGRATION_V26,
  ],
  stores: (db) => ({
    feedback: new SqliteFeedbackRepository(db),
    reactionSettings: new SqliteReactionSettingsRepository(db),
    reactionReads: new SqliteReactionReadRepository(db),
  }),
  routes: feedbackRoutes,
  // The rated agent reviews a proposed note before the human is asked (ADR 0184).
  interceptors: [noteReviewStep],
  cli: [FEEDBACK_CLI],
  external: FEEDBACK_EXTERNAL,
  // Its curator writes notes with the memory feature's code.
  dependsOn: ["memory"],
});
