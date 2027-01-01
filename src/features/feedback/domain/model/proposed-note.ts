// A note proposed for a rated agent's memory (ADR 0126), and what its review
// says of a new proposal (ADR 0184).

import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import {
  type MemoryScope,
  matchingNotes,
  noteText,
  type Topic,
} from "../../../memory/domain/model/topic.ts";
import type { Feedback, FeedbackAction as Recorded } from "./feedback.ts";

/**
 * A note for the memory of the agent whose result a feedback rated; `agent` is
 * filled in from the feedback before the gate.
 */
export type AmendMemory = {
  kind: "amend_memory";
  feedbackId: string;
  op: "remember" | "forget";
  scope: MemoryScope;
  topic: string;
  note: string;
  description?: string;
  agent?: AgentId;
};

/** The gate's `ask` that a review answers, and the rule of its grant. */
export const REVIEW_RULE = "amend_memory/4";

/** After this many rejected notes in one triage task, no more are reviewed. */
export const REJECTIONS_MAX = 3;

/**
 * A note as memory will hold it: one line, without the msg tags the write
 * strips. So the approval, the review and the write see the same text.
 */
export function storedText(note: string): string {
  let text = note.replace(/\s+/g, " ").trim();
  // noteText drops the last tag only, and tags can be stacked.
  while (noteText(text) !== text) text = noteText(text);
  return text;
}

type Note = Pick<AmendMemory, "op" | "scope" | "topic" | "note">;

export const sameNote = (a: Note, b: Note): boolean =>
  a.op === b.op &&
  a.scope === b.scope &&
  a.topic === b.topic &&
  a.note === b.note;

/** The text of each note of the topic that a forget's `part` matches. */
export const matchedTexts = (topic: Topic | undefined, part: string) =>
  topic ? matchingNotes(topic, part).map(noteText) : [];

const rejection = (agent: string, reason: string, rejected: number) =>
  `error: ${agent} rejected this note: ${reason} (tries left: ${Math.max(0, REJECTIONS_MAX - rejected)})`;

/** The texts a proposal is refused with. */
export const refusalText = {
  notOneNote: (part: string, hits: number, topic: string) =>
    `error: a forget must match one note; '${part}' matches ${hits} in topic '${topic}'`,
  alreadyAsked: (card: string, part: unknown) =>
    `error: a forget of this note already waits for the human (request ${card}, quoting '${part}'); nothing new was asked`,
  underReview: "error: a note is under review; call again after it",
  newTopic: (topic: string) =>
    `error: topic '${topic}' is new; give it a description`,
  taskEnded: (task: string) =>
    `error: task ${task} has ended; the note was not saved`,
  rejected: rejection,
  changed: (part: string) =>
    `error: the note '${part}' matches changed during the review; nothing was removed`,
};

type Review = Extract<Recorded, { kind: "review" }>;

const reviewsIn = (feedback: Feedback, task: string): Review[] =>
  feedback.actions.filter(
    (a): a is Review => a.kind === "review" && a.task === task,
  );

export const rejectedIn = (feedback: Feedback, task: string): number =>
  reviewsIn(feedback, task).filter((r) => r.verdict === "reject").length;

/**
 * What the reviews of this triage task mean for a new proposal. `proposed` is
 * the action with the whole note a forget matches. `asked` was reviewed once
 * already and is never reviewed again, so a human's no stands.
 */
export function earlierReview(
  feedback: Feedback,
  task: string,
  action: AmendMemory,
  proposed: AmendMemory,
): { refused: string } | "asked" | "new" {
  const rejected = rejectedIn(feedback, task);
  const earlier = reviewsIn(feedback, task).filter((r) =>
    sameNote(r, proposed),
  );
  const refused = earlier.find((r) => r.verdict === "reject");
  if (refused) {
    return {
      refused: rejection(feedback.agent, refused.reason, rejected),
    };
  }
  const written = feedback.actions.some(
    (a) => a.kind === "memory" && sameNote(a, action),
  );
  if (written && earlier.some((r) => r.verdict === "accept")) {
    return { refused: "already saved" };
  }
  if (earlier.length > 0) return "asked";
  if (rejected >= REJECTIONS_MAX) {
    return {
      refused: `error: ${rejected} notes were already rejected in this task; resolve the feedback instead`,
    };
  }
  return "new";
}
