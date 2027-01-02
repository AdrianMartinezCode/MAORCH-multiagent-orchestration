// The notices an outside session is told (ADR 0118): what wakes it, and the
// words of each line.

import { Approval } from "../../../approval/domain/model/approval.ts";
import type { Question } from "../../../question/domain/model/question.ts";
import type { Caller } from "../../../shared/caller.ts";
import { clip } from "../../../shared/clip.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { TaskEvent } from "../../../task/domain/model/task-event.ts";
import type { SubscriberState } from "./subscription.ts";

/** Every notice line starts with this, so a session can tell them apart. */
export const NOTICE_PREFIX = "[agentbus]";

/** Longest the notices route waits, below an MCP or hook client's patience. */
export const MAX_NOTICE_WAIT_SECONDS = 25;

export type Notice = { readonly line: string; readonly wakes: boolean };

/** What a session has not been told yet, and where telling it leaves it. */
export type PendingNotices = {
  notices: Notice[];
  next: SubscriberState;
  /** Whether every event up to the store's latest was looked at. */
  complete: boolean;
};

export type WaitResult = { subscribed: boolean; notices: string[] };

export const Notice = {
  /** Whether the event needs the session: a question, or the task ended. */
  actionable(e: TaskEvent): boolean {
    if (e.type === "task.state") {
      return (
        e.data.state === "input-required" ||
        Task.isFinal(e.data.state as Task["state"])
      );
    }
    return e.type === "run.stalled" && e.data.resumed !== true;
  },

  /** On the end of a task the caller created itself: the features' hints (ADR 0126, 0128). */
  hint(caller: Caller, task: Task, e: TaskEvent, hints: string[]): string {
    const state = e.type === "task.state" ? e.data.state : undefined;
    if (task.requestedBy !== caller) return "";
    return (state === "completed" || state === "failed") && hints.length > 0
      ? ` (${hints.join("; ")})`
      : "";
  },

  milestone: (milestone: string, hint: string, wakes: boolean): Notice => ({
    line: `${NOTICE_PREFIX} ${milestone}${hint}`,
    wakes,
  }),

  approval: (a: Approval, taskId: string): Notice => ({
    line: `${NOTICE_PREFIX} [${a.agent} · ${taskId}] approval needed: ${clip(Approval.summarize(a), 160)} (approval ${a.id}: decide_approval if the human granted it to you, otherwise the human decides on the page)`,
    wakes: true,
  }),

  /** `trusted`: the human trusts the session's relays, so one applies at once (ADR 0223). */
  question(q: Question, taskId: string, trusted: boolean): Notice {
    const options = q.options.length
      ? ` options: ${q.options.join(" | ")}`
      : "";
    const asked = clip(q.question, 200);
    const whole =
      asked === clip(q.question, Number.POSITIVE_INFINITY)
        ? ""
        : ` (cut: the whole question is in get_task ${taskId}, pending_questions)`;
    const how = trusted
      ? `(the human trusts this session: ask them here and relay their answer with answer_question ${q.id}, which reaches the agent at once; they can also answer on the page at /tasks/${taskId} or with pnpm cli answer ${q.id})`
      : `(only the human answers: on the page at /tasks/${taskId}, or with pnpm cli answer ${q.id}; relay their answer with answer_question for them to confirm)`;
    return {
      line: `${NOTICE_PREFIX} [${q.agent} · ${taskId}] asks the human: "${asked}"${whole}${clip(options, 160)} ${how}`,
      wakes: true,
    };
  },

  waitingTask: (task: Task): string =>
    `task ${task.id} (${task.agent}) asks a question: get_task, then reply_task`,

  waitingApproval: (a: Approval): string =>
    `approval ${a.id} (${a.agent}): ${clip(Approval.summarize(a), 120)}`,

  waitingQuestion: (q: Question): string =>
    `question ${q.id} to the human (${q.agent}): ${clip(q.question, 120)}`,
};
