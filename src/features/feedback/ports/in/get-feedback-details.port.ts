import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { TaskEvent } from "../../../../core/task/domain/model/task-event.ts";
import type {
  FeedbackView,
  shownTopic,
} from "../../domain/model/feedback-view.ts";
import type { GetFeedbackDetailsQuery } from "../../queries/get-feedback-details/get-feedback-details.query.ts";

type ShownTopics = ReturnType<typeof shownTopic>[];

/** What the curator reads of one feedback. */
export type FeedbackDetails = {
  feedback: FeedbackView;
  task: { task: Task; subtasks: Task[]; events: TaskEvent[] } | null;
  /** The rated agent; null when it no longer exists. */
  agent: AgentSpec | null;
  memory: {
    role: ShownTopics;
    project: { repo: string; topics: ShownTopics } | null;
  };
};

export interface GetFeedbackDetailsPort
  extends UseCase<GetFeedbackDetailsQuery, FeedbackDetails> {}
