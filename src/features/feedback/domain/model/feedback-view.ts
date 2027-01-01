// How feedback reads in tool results, the API and the CLI (ADR 0126).

import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";
import { noteText, type Topic } from "../../../memory/domain/model/topic.ts";
import type { Feedback } from "./feedback.ts";

export type FeedbackView = Feedback & {
  /** The triage task's state, so a failed or stopped triage shows. */
  triageState?: TaskState;
};

/** The feedback with the state of its triage task, when that task exists. */
export const feedbackView = (
  f: Feedback,
  triage: { state: TaskState } | null | undefined,
): FeedbackView => ({ ...f, ...(triage && { triageState: triage.state }) });

/** One line per feedback, for the CLI and notices. */
export function feedbackLine(v: FeedbackView): string {
  const cats = v.categories.length ? ` [${v.categories.join(", ")}]` : "";
  const triage = v.triageTaskId
    ? ` triage ${v.triageTaskId}${v.triageState ? ` (${v.triageState})` : ""}`
    : "";
  return `${v.id}  ${v.taskId}  ${v.agent}  ${v.rating}${cats}  ${v.status}${triage}  by ${v.givenBy}`;
}

/** How many of the rated task's last events the curator reads. */
export const DETAIL_EVENTS = 15;

/** A topic of the rated agent as the curator reads it. */
export const shownTopic = (t: Topic) => ({
  topic: t.name,
  description: t.description,
  notes: t.notes.map(noteText),
});

/** How many feedbacks the curator lists: 20, or what it asks up to 50. */
export const curatorLimit = (limit: unknown): number =>
  Math.min(typeof limit === "number" && limit > 0 ? limit : 20, 50);
