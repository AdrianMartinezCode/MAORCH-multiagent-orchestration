// Whom each mention of a message reaches (semantics.md, "Mentions").

import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";
import { matches } from "./mention.ts";

export type ReachState =
  | "running"
  | "idle"
  | "ended"
  | "not started"
  | "takes no part";

/** One that a mention means; `taskId` is null for an agent with no task. */
export type Reached = {
  readonly taskId: string | null;
  readonly agent: string;
  readonly state: ReachState;
};

export type MentionReach = {
  readonly mention: string;
  /** False: it names nobody, so it is plain text and worth a warning. */
  readonly known: boolean;
  readonly reached: readonly Reached[];
};

/** A task of the channel; one made in this turn has no state yet. */
export type ReachTarget = {
  readonly taskId: string;
  readonly agent: string;
  readonly state?: TaskState;
};

export type ReachScope = {
  readonly authorTaskId: string;
  readonly ownerTaskId: string;
  readonly targets: readonly ReachTarget[];
  readonly takesPart: (agent: string) => boolean;
  /** The mentioned words that are agents that exist. */
  readonly agents: ReadonlySet<string>;
};

const STATES: Record<TaskState, ReachState> = {
  submitted: "not started",
  working: "running",
  "input-required": "idle",
  completed: "ended",
  failed: "ended",
  canceled: "ended",
};

export function reachOf(mention: string, scope: ReachScope): MentionReach {
  const { takesPart } = scope;
  const meant = scope.targets.filter((target) =>
    matches(mention, {
      ...target,
      ownsChannel: target.taskId === scope.ownerTaskId,
    }),
  );
  const reached = meant
    .filter((target) => target.taskId !== scope.authorTaskId)
    .map(({ taskId, agent, state }) => ({
      taskId,
      agent,
      state: takesPart(agent)
        ? STATES[state ?? "submitted"]
        : ("takes no part" as const),
    }));
  if (meant.length > 0 || mention === "all" || mention === "lead") {
    return { mention, known: true, reached };
  }
  if (!scope.agents.has(mention)) return { mention, known: false, reached };
  const state = takesPart(mention) ? "not started" : "takes no part";
  return {
    mention,
    known: true,
    reached: [{ taskId: null, agent: mention, state }],
  };
}
