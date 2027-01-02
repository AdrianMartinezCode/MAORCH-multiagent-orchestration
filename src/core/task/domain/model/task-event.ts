// A task's stored event log (ADR 0064).
import type { Caller } from "../../../shared/caller.ts";

export type TaskEventType =
  | "task.state"
  | "run.started"
  | "tool.called"
  | "subagent.started"
  | "subagent.done"
  | "run.done"
  | "run.timeout"
  | "run.stalled"
  | "message"
  /** A run's plan was set, revised, approved or a step marked (ADR 0120). */
  | "plan.updated"
  /** Someone rated the task's result, or its feedback was resolved (ADR 0126). */
  | "feedback.given"
  | "feedback.resolved"
  /** An approved `land_plugin` landed this checkout; `register_plugin` may follow without an ask (ADR 0161). */
  | "plugin.landed"
  /** `register_plugin` added this task's workspace as a plugin (ADR 0161). */
  | "plugin.registered";

export type TaskEvent = {
  readonly taskId: string;
  /** From 1, per task. */
  readonly seq: number;
  readonly type: TaskEventType;
  readonly data: Readonly<Record<string, unknown>>;
  readonly at: string;
};

/** The events an outside watcher gets; tool calls and run starts stay on the page. */
export const MILESTONES: readonly TaskEventType[] = [
  "task.state",
  "subagent.started",
  "subagent.done",
  "run.done",
  "run.timeout",
  "run.stalled",
];

/** The question a waiting task asks: it is in its last state event. */
export function askedQuestion(
  events: readonly TaskEvent[],
): string | undefined {
  const asked = events.findLast((e) => e.type === "task.state")?.data.question;
  return typeof asked === "string" ? asked : undefined;
}

/**
 * Whether the task still asks the question of the state event `seq`, so an
 * answer to it is in time: it is the last state event, and it waits for input.
 */
export function stillAsks(events: readonly TaskEvent[], seq: number): boolean {
  const last = events.findLast((e) => e.type === "task.state");
  return last?.seq === seq && last.data.state === "input-required";
}

/**
 * The `seq` of the quiet question the task waits on, if it waits on one. A quiet
 * question's answer is stored and sends the task's agent no message: whoever
 * asked for it reads it.
 */
export function openQuietQuestion(
  events: readonly TaskEvent[],
): number | undefined {
  const last = events.findLast((e) => e.type === "task.state");
  return last?.data.state === "input-required" && last.data.quiet === true
    ? last.seq
    : undefined;
}

export type QuietQuestion = Readonly<{
  /** Of the state event that asked; a reply's `asked` is this. */
  seq: number;
  question: string;
  open: boolean;
  /** Absent while open, and when it was taken back or the task ended. */
  reply?: Readonly<{
    from: Caller;
    message: string;
    via?: string;
    at: string;
  }>;
}>;

/**
 * The last quiet question of a task, from its `task.state` and `message` events,
 * or null when it was asked none. The reply that answered it names its `seq`.
 */
export function quietQuestion(
  states: readonly TaskEvent[],
  messages: readonly TaskEvent[],
): QuietQuestion | null {
  const asked = states.findLast((e) => e.data.quiet === true);
  if (!asked) return null;
  const reply = messages.find((e) => e.data.answers === asked.seq);
  return {
    seq: asked.seq,
    question: String(asked.data.question),
    open: stillAsks(states, asked.seq),
    ...(reply && {
      reply: {
        from: reply.data.from as Caller,
        message: String(reply.data.body),
        ...(typeof reply.data.via === "string" && { via: reply.data.via }),
        at: reply.at,
      },
    }),
  };
}

/**
 * What a task recorded about plugins (ADR 0161): the checkouts an approved
 * `land_plugin` landed and the plugins `register_plugin` added, from its
 * `plugin.landed` and `plugin.registered` events. Empty lists are left out.
 */
export function pluginMarks(
  landed: readonly TaskEvent[],
  registered: readonly TaskEvent[],
): { landedCheckouts?: string[]; registeredPlugins?: string[] } {
  const checkouts = landed.map((e) => String(e.data.checkout));
  const plugins = registered.map((e) => String(e.data.plugin));
  return {
    ...(checkouts.length > 0 && { landedCheckouts: checkouts }),
    ...(plugins.length > 0 && { registeredPlugins: plugins }),
  };
}
