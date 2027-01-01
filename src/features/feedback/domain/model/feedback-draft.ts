// The checks and limits of a given feedback (ADR 0126, 0172, 0173).

import { isEvalCaller } from "../../../../core/shared/caller.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import { InvalidFeedbackError } from "../errors/invalid-feedback.error.ts";
import { NotYourSubtaskError } from "../errors/not-your-subtask.error.ts";
import { TaskNotEndedError } from "../errors/task-not-ended.error.ts";
import { TrialNotRatedError } from "../errors/trial-not-rated.error.ts";
import type { Feedback } from "./feedback.ts";
import {
  CATEGORIES,
  FEEDBACK_STATUSES,
  type FeedbackCategory,
  type FeedbackSource,
  type FeedbackStatus,
  GIVEN_SOURCES,
  RATINGS,
  type Rating,
  RESOLUTIONS,
  type Resolution,
} from "./feedback-values.ts";

/** Longest comment or expected result, in characters. */
export const TEXT_MAX = 4000;

const oneOf = <T extends string>(
  values: readonly T[],
  v: unknown,
  name: string,
): T => {
  const found = values.find((x) => x === v);
  if (found === undefined) {
    throw new InvalidFeedbackError(
      `'${name}' must be one of ${values.join(", ")}`,
    );
  }
  return found;
};

export const ratingOf = (v: unknown): Rating => oneOf(RATINGS, v, "rating");

export const sourceOf = (v: unknown): FeedbackSource =>
  oneOf(GIVEN_SOURCES, v ?? "user", "source");

export const statusOf = (v: unknown): FeedbackStatus =>
  oneOf(FEEDBACK_STATUSES, v, "status");

export const resolutionOf = (v: unknown): Resolution =>
  oneOf(RESOLUTIONS, v, "status");

export function text(v: unknown, name: string): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") {
    throw new InvalidFeedbackError(`'${name}' must be a string`);
  }
  const t = v.trim();
  if (t.length > TEXT_MAX) {
    throw new InvalidFeedbackError(
      `'${name}' has ${t.length} characters; keep it to ${TEXT_MAX}`,
    );
  }
  return t === "" ? undefined : t;
}

const isCategory = (v: unknown): v is FeedbackCategory =>
  CATEGORIES.some((c) => c === v);

export function categoriesOf(v: unknown): FeedbackCategory[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || !v.every(isCategory)) {
    throw new InvalidFeedbackError(
      `'categories' must be a list of: ${CATEGORIES.join(", ")}`,
    );
  }
  return [...new Set(v)];
}

/** Whether a feedback starts a triage: anything but a plain good rating. */
export const asksForSomething = (f: {
  rating: Rating;
  comment?: string | undefined;
  expected?: string | undefined;
  noTriage?: boolean | undefined;
}): boolean =>
  !f.noTriage && (f.rating !== "good" || !!f.comment || !!f.expected);

export function checkEnded(task: Task): void {
  if (!Task.isFinal(task.state)) throw new TaskNotEndedError(task);
}

export function checkSubtask(task: Task, currentTask: string): void {
  if (task.parentTaskId !== currentTask) {
    throw new NotYourSubtaskError(task.id, currentTask);
  }
}

const isTrial = (requester: string | undefined) =>
  requester !== undefined && isEvalCaller(requester);

/** `rootRequester` is who asked for the root of the rating agent's tree. */
export function checkNotTrial(task: Task, rootRequester?: string): void {
  if (isTrial(task.requestedBy) || isTrial(rootRequester)) {
    throw new TrialNotRatedError(task.id);
  }
}

/** Whether a task shows its feedback, or how to give it. */
export const ratable = (task: Task): boolean =>
  Task.isFinal(task.state) && !isTrial(task.requestedBy);

/** The lesson or quote of a reaction, cut to the limit; none when blank. */
export const reactionText = (s: string | undefined): string | undefined => {
  const t = s?.trim();
  return t ? t.slice(0, TEXT_MAX) : undefined;
};

/** A reaction never overwrites a rating anyone gave on purpose. */
export const mayRecordReaction = (given: Feedback[]): boolean =>
  given.every((f) => f.source === "reaction");

/** The data of the `feedback.given` event on the rated task. */
export const givenEvent = (f: Feedback, updated: boolean) => ({
  feedback: f.id,
  by: f.givenBy,
  rating: f.rating,
  categories: f.categories,
  updated,
});
