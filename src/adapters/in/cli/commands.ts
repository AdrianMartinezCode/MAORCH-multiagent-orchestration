import type { CancelThreadPort } from "../../../core/engine/cancel-thread/cancel-thread.port.ts";
import type {
  ApprovalUseCases,
  EntityDeps,
} from "../../../core/engine/entity-use-cases.ts";
import type { AnnounceEndedThreadsPort } from "../../../core/message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../../../core/message/ports/in/dismiss-stale-waits.port.ts";
import type { AnswerQuestionPort } from "../../../core/question/ports/in/answer-question.port.ts";
import type { ListPendingQuestionsPort } from "../../../core/question/ports/in/list-pending-questions.port.ts";
import type { ApplyTaskChangesPort } from "../../../core/task/ports/in/apply-task-changes.port.ts";
import type { ListWorkflowsPort } from "../../../core/workflow/ports/in/list-workflows.port.ts";
import type { FeatureUseCases } from "../../../features/types.ts";
import type { Store } from "../../../ports/store/store.ts";

export type CommandContext = {
  /** All the ports: `run` and `serve` hand them to the stack (`main/run.ts`). */
  store: Store;
  /** The task's use cases a command needs; `serve`'s stack builds its own. */
  tasks: {
    applyTaskChanges: ApplyTaskChangesPort;
    cancelThread: CancelThreadPort;
    dismissStaleWaits: DismissStaleWaitsPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
    answerQuestion: AnswerQuestionPort;
    listPendingQuestions: ListPendingQuestionsPort;
  };
  /** The approval's use cases a command needs. */
  approvals: Pick<ApprovalUseCases, "listPending" | "decide">;
  /** The features' use cases. */
  features: FeatureUseCases;
  /** The workflow's queries a command needs. */
  workflowViews: { listWorkflows: ListWorkflowsPort };
  /** The database file, locked by `run` and `serve` (ADR 0099). */
  db?: string;
  agentsDir: string;
  out: (line: string) => void;
  /**
   * Maintenance only `serve` asks for. `start` calls it once it holds the
   * database lock, before it recovers claims and before the server listens.
   */
  repair?: () => void;
} & EntityDeps;

/** A bad command line: the usage text follows the message, exit code 2. */
export class UsageError extends Error {}
