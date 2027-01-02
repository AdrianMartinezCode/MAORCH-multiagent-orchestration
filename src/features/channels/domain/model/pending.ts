// What the next step of an instance adds from one channel, by the table "When an
// instance reads".

import type { Instance } from "./channel.ts";
import type { ChannelMessage } from "./channel-message.ts";
import { STEP_MAX_CHARS, stepText } from "./channel-text.ts";
import { matches, mentionsIn } from "./mention.ts";

/** So many pending messages are given in full without a mention. */
export const PENDING_IN_FULL = 8;
/** Inside a turn the pending line comes at most once in so many tool calls. */
export const TOOL_CALLS_BETWEEN_LINES = 20;

/** The instance that reads. */
export type Reader = Instance & {
  /** When its task was made: what is older is old. ISO 8601. */
  readonly since: string;
  /** No instance of its agent was in the channel before it. */
  readonly firstOfAgent: boolean;
};

/** Where a step is. */
export type StepAt = {
  /** The session, or the trigger message and its attempt. */
  readonly context: string;
  readonly turn: string;
  /** The tool calls of the turn so far; 0 at its start. */
  readonly toolCall: number;
};

/** What is kept for one instance and channel. */
export type ReadState = {
  readonly context: string;
  /** The last message given in full. */
  readonly given: number;
  /** What was given in an earlier context: up to this number. */
  readonly before: number;
  /** The last message a pending line of this context went up to. */
  readonly shown: number;
  /** The last message whose replies to own posts were counted. */
  readonly replies: number;
  /** A delivery in full that has not ended: the last message it gives. */
  readonly delivery: number | null;
  /** Where the last pending line was added. */
  readonly line: { readonly turn: string; readonly toolCall: number } | null;
};

export type Addition =
  | { readonly kind: "full"; readonly messages: readonly ChannelMessage[] }
  | { readonly kind: "line"; readonly messages: readonly ChannelMessage[] }
  | { readonly kind: "replies"; readonly count: number };

export type NextStep = {
  readonly addition: Addition;
  /** To be stored when the text is added. */
  readonly read: ReadState;
};

/** The read state as `context` sees it: what another one was given is old. */
function readIn(context: string, stored: ReadState | null): ReadState {
  if (stored?.context === context) return stored;
  return {
    context,
    given: stored?.given ?? 0,
    before: stored?.given ?? 0,
    shown: 0,
    replies: stored?.replies ?? 0,
    delivery: stored?.delivery ?? null,
    line: null,
  };
}

/** The next part of a delivery: what of `queue` fits into one step. */
function deliver(
  queue: readonly ChannelMessage[],
  until: number,
  read: ReadState,
): NextStep {
  const fits = (count: number) => {
    const messages = queue.slice(0, count);
    const channelId = messages[0]?.channelId ?? "";
    const text = stepText(channelId, { kind: "full", messages });
    return text.length <= STEP_MAX_CHARS;
  };
  let count = 1;
  while (count < queue.length && fits(count + 1)) count += 1;
  const messages = queue.slice(0, count);
  const unfinished = count < queue.length;
  return {
    addition: { kind: "full", messages },
    read: {
      ...read,
      given: unfinished ? (messages.at(-1)?.seq ?? until) : until,
      delivery: unfinished ? until : null,
    },
  };
}

function lineMayCome(at: StepAt, { line }: ReadState): boolean {
  if (at.toolCall === 0 || line === null || line.turn !== at.turn) return true;
  return at.toolCall - line.toolCall >= TOOL_CALLS_BETWEEN_LINES;
}

/**
 * `messages` are all of the channel, by their number. Null: nothing is added and
 * nothing has to be stored.
 */
export function nextStep(
  reader: Reader,
  at: StepAt,
  stored: ReadState | null,
  messages: readonly ChannelMessage[],
): NextStep | null {
  const read = readIn(at.context, stored);
  const last = messages.at(-1)?.seq ?? 0;
  const mentioned = (message: ChannelMessage) =>
    mentionsIn(message.text, message.authorTaskId);
  const mentionsReader = (message: ChannelMessage) =>
    mentioned(message).some((word) => matches(word, reader));
  /** Older than the task: it is only ever a headline and starts nothing. */
  const isOld = (message: ChannelMessage) =>
    message.createdAt < reader.since &&
    !(reader.firstOfAgent && mentioned(message).includes(reader.agent));

  const others = messages.filter((m) => m.authorTaskId !== reader.taskId);
  const relevant = others.filter(
    (m) => m.replyTo === null || mentionsReader(m),
  );
  const pending = relevant.filter((m) => m.seq > read.given && !isOld(m));

  const until = read.delivery;
  if (until !== null) {
    const rest = pending.filter((m) => m.seq <= until);
    if (rest.length > 0) return deliver(rest, until, read);
  }
  const end = pending.at(-1)?.seq;
  if (
    end !== undefined &&
    (pending.length >= PENDING_IN_FULL || pending.some(mentionsReader))
  ) {
    return deliver(pending, end, read);
  }

  const unshown = relevant.filter(
    (m) =>
      m.seq > read.shown &&
      (m.seq > read.given || m.seq <= read.before || isOld(m)),
  );
  if (unshown.length > 0) {
    if (!lineMayCome(at, read)) return null;
    const line = { turn: at.turn, toolCall: at.toolCall };
    return {
      addition: { kind: "line", messages: unshown },
      read: { ...read, delivery: null, shown: last, line },
    };
  }

  const ownPosts = new Set(
    messages
      .filter((m) => m.replyTo === null && m.authorTaskId === reader.taskId)
      .map((m) => m.id),
  );
  const count = others.filter(
    (m) =>
      m.seq > read.replies &&
      m.replyTo !== null &&
      ownPosts.has(m.replyTo) &&
      !mentionsReader(m),
  ).length;
  if (count === 0) return null;
  return {
    addition: { kind: "replies", count },
    read: { ...read, delivery: null, replies: last },
  };
}
