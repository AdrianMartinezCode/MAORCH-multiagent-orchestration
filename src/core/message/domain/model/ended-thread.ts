// When a thread ends, its messages stop and what waits on the human in it is
// dismissed (ADR 0093): no agent is woken, and approved but unused grants stop
// working.

import type { Approval } from "../../../approval/domain/model/approval.ts";
import type { Question } from "../../../question/domain/model/question.ts";

export type DismissedWaits = {
  readonly approvals: readonly Approval[];
  readonly questions: readonly Question[];
};

/** A thread that ended: the messages it stopped and what it dismissed. */
export type EndedThread = DismissedWaits & {
  readonly thread: string;
  readonly ids: readonly string[];
};

export const EndedThread = {
  /** Whether ending the thread changed anything worth announcing. */
  changed: (ended: EndedThread): boolean =>
    ended.ids.length + ended.approvals.length + ended.questions.length > 0,
};
