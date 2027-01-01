import { DomainError } from "../../../../core/shared/domain.error.ts";

/** The giver's earlier feedback on the task is still being triaged. */
export class TriageRunningError extends DomainError {
  readonly kind = "invalid";

  constructor(feedbackId: string | undefined, taskId: string) {
    super(
      `your feedback ${feedbackId} is being triaged in task ${taskId}; answer or cancel that task first`,
    );
  }
}
