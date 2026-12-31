// An outside session relays its human's answer; it counts only once the human
// confirms it on the page (ADR 0144), or at once when the human set the caller
// as trusted from the CLI (ADR 0146). `confirmProposal` is the one new caller
// of `answerQuestion`: the page's route calls it, and `relayAnswer` for a
// trusted caller.

import type { Caller } from "../../../core/domain/caller.ts";
import type { Question } from "../../../core/question/domain/model/question.ts";
import { DomainError } from "../../../core/shared/domain.error.ts";
import { RefusedError } from "../../../core/shared/refused.error.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import type { CheckThreadEndedPort } from "../../../core/task/ports/in/check-thread-ended.port.ts";
import type { GetTaskPort } from "../../../core/task/ports/in/get-task.port.ts";
import { CheckThreadEndedQuery } from "../../../core/task/queries/check-thread-ended/check-thread-ended.query.ts";
import { GetTaskQuery } from "../../../core/task/queries/get-task/get-task.query.ts";
import type { EventPublisher } from "../../../ports/events.ts";
import type { Repositories } from "../../../ports/store/store.ts";
import {
  AnswerError,
  type AnswerPorts,
  type AnswerTasks,
  answerQuestion,
  answerText,
  type QuestionAnswer,
} from "./answer.ts";

/** What proposing reads and writes. */
export type ProposePorts = Pick<Repositories, "questions">;

/** The tasks that say whose a question is, and whether its thread ended. */
export type ProposeTasks = {
  getTask: GetTaskPort;
  checkThreadEnded: CheckThreadEndedPort;
};

/**
 * Stores `answer` as `caller`'s proposal on a question of a live task in its
 * trees (the scope of `decide_approval`). The question stays pending and
 * nothing is sent; a new proposal replaces the old one.
 */
export function proposeAnswer(
  deps: {
    store: ProposePorts;
    tasks: ProposeTasks;
    events?: EventPublisher;
  },
  caller: Caller,
  id: string,
  answer: QuestionAnswer,
): { question: Question; taskId: string } {
  const { store } = deps;
  const q = store.questions.get(id);
  const refused = new RefusedError(
    `no pending question ${id} of yours`,
    "not_found",
  );
  if (q?.status !== "pending") throw refused;
  const taskId = Task.idOf(q.thread);
  if (
    !taskId ||
    deps.tasks.checkThreadEnded.execute(new CheckThreadEndedQuery(q.thread)) ||
    !inTreeOf(deps.tasks.getTask, caller, taskId)
  ) {
    throw refused;
  }
  let line: string;
  try {
    line = answerText(q, answer);
  } catch (e) {
    if (e instanceof AnswerError) throw new RefusedError(e.message, "invalid");
    throw e;
  }
  const text = answer.text?.trim();
  const question = store.questions.propose(id, {
    ...(answer.choices?.length && { choices: answer.choices }),
    ...(text && { text }),
    answer: line,
    by: caller,
  });
  deps.events?.emit({ type: "question_proposed", question });
  return { question, taskId };
}

/** Whether the human trusts `caller`'s relayed answers; read on every call, so revoking is immediate (ADR 0146). */
export function trustsAnswers(
  store: Pick<Repositories, "externals">,
  caller: Caller,
): boolean {
  if (!caller.startsWith("external:")) return false;
  const name = caller.slice("external:".length);
  return store.externals.get(name)?.trustsAnswers === true;
}

/**
 * `proposeAnswer`, and when the human trusts `caller`, the answer at once: the
 * proposal stays as the record and is confirmed in code with every check of the
 * page's confirm (ADR 0146). Otherwise it waits for the page's Confirm.
 */
export function relayAnswer(
  deps: {
    store: ProposePorts & AnswerPorts & Pick<Repositories, "externals">;
    tasks: ProposeTasks & AnswerTasks;
    events?: EventPublisher;
  },
  caller: Caller,
  id: string,
  answer: QuestionAnswer,
): { question: Question; taskId: string; applied: boolean } {
  const proposed = proposeAnswer(deps, caller, id, answer);
  const at = proposed.question.proposal?.at;
  if (!at || !trustsAnswers(deps.store, caller)) {
    return { ...proposed, applied: false };
  }
  const { question } = confirmProposal(deps, id, at, "trusted");
  return { question, taskId: proposed.taskId, applied: true };
}

/**
 * The human confirmed the proposal made at `proposedAt`: it becomes the
 * answer. A proposal swapped since the page loaded is a 409, so the human
 * never confirms an answer they did not see. `trusted` is the human's setting
 * confirming it in code (ADR 0146).
 */
export function confirmProposal(
  deps: { store: AnswerPorts; tasks: AnswerTasks; events?: EventPublisher },
  id: string,
  proposedAt: string,
  how: "confirmed" | "trusted" = "confirmed",
): { question: Question } {
  const q = deps.store.questions.get(id);
  if (!q) throw new AnswerError(`no question ${id}`, 404);
  if (q.status !== "pending") {
    throw new AnswerError(`question ${id} is already answered`, 409);
  }
  const p = q.proposal;
  if (!p) throw new AnswerError(`question ${id} has no proposal`, 409);
  if (p.at !== proposedAt) {
    throw new AnswerError(
      `the proposal on question ${id} changed; look at it again`,
      409,
    );
  }
  return answerQuestion(
    deps,
    id,
    {
      ...(p.choices && { choices: p.choices }),
      ...(p.text && { text: p.text }),
    },
    { by: p.by, how },
  );
}

/** Whether the task is the caller's, or below one of the caller's. */
function inTreeOf(
  getTask: GetTaskPort,
  caller: Caller,
  taskId: string,
): boolean {
  try {
    getTask.execute(new GetTaskQuery(caller, taskId, 0));
    return true;
  } catch (e) {
    if (e instanceof DomainError) return false;
    throw e;
  }
}
