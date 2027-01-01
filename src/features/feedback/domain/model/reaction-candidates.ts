// Which finished tasks a message of the human may be about (ADR 0172).

import { Task } from "../../../../core/task/domain/model/task.ts";
import { SUMMARY_MAX } from "./reaction-prompt.ts";
import type { Candidate, Reading } from "./reaction-reading.ts";

/** Most tasks one message is read against. */
export const MAX_CANDIDATES = 3;
/** How far back a message looks when there was no message before it. */
export const DEFAULT_WINDOW_MS = 2 * 60 * 60 * 1000;

export type ReactionMessage = {
  /** The transcript entry's id, which makes one message read once. */
  uuid: string;
  /** When the human wrote it, ISO. */
  at: string;
  /** When the human's message before it was written, ISO, when there was one. */
  prevAt?: string;
  text: string;
};

const clip = (s: string) =>
  s.length > SUMMARY_MAX ? s.slice(0, SUMMARY_MAX) : s;

const summary = (t: Task): Candidate => ({
  id: t.id,
  request: clip(t.input.trim()),
  result: clip((t.result ?? (t.error ? `failed: ${t.error}` : "")).trim()),
});

/**
 * The tasks that are finished and ended after the message before this one (or
 * the window's start) and before this one, newest first, at most 3, as the
 * reader is told of them. The dry run uses it too.
 */
export function candidatesAmong(
  tasks: Task[],
  m: { at: string; prevAt?: string | null | undefined },
): Candidate[] {
  const at = Date.parse(m.at);
  const since = m.prevAt ? Date.parse(m.prevAt) : at - DEFAULT_WINDOW_MS;
  return tasks
    .filter((t) => {
      const ended = Date.parse(t.updatedAt);
      return Task.isFinal(t.state) && ended > since && ended < at;
    })
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, MAX_CANDIDATES)
    .map(summary);
}

/** The key that makes one message of one session read once. */
export const readKey = (session: string, uuid: string): string =>
  `${session}:${uuid}`;

/** The reaction a reading asks to store, or why there is none. */
export function reactionIn(reading: Reading | null) {
  if (!reading) return "unread" as const;
  const { task, rating, lesson, quote } = reading;
  if (rating === "none" || !task) return "none" as const;
  return {
    taskId: task,
    rating,
    ...(lesson && { lesson }),
    ...(quote && { quote }),
  };
}

/** The UTC day (`YYYY-MM-DD`) the daily cap counts. */
export const utcDay = (ms: number): string =>
  new Date(ms).toISOString().slice(0, 10);

export const capReached = (dailyCap: number): string =>
  `feedback: reaction_skipped: the daily cap of ${dailyCap} reads is reached; no more until tomorrow (UTC)`;
