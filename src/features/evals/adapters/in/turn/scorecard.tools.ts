// The evals team's reads of how agents are doing (ADR 0162 §6, E4), offered to
// agents with `runs_evals`: `get_scorecard`, `sample_tasks` and
// `get_self_measures`. Each is gated by a term the rules match on (the gate
// decides by the agent's role): `eval_read(Op)`.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import type { FeatureAction } from "../../../../../core/gate/domain/model/action.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import type { FeatureTool } from "../../../../types.ts";
import { runsEvals } from "../../../domain/model/eval-role.ts";
import { parseSince } from "../../../domain/model/since.ts";
import {
  DEFAULT_SAMPLE,
  MAX_SAMPLE,
} from "../../../domain/model/task-sample.ts";
import { GetScorecardsQuery } from "../../../queries/get-scorecards/get-scorecards.query.ts";
import { GetSelfMeasuresQuery } from "../../../queries/get-self-measures/get-self-measures.query.ts";
import { SampleSignalTasksQuery } from "../../../queries/sample-signal-tasks/sample-signal-tasks.query.ts";

/** A read of the evals data; `op` names it for the gate (`eval_read(Op)`). */
type EvalRead = {
  kind: "eval_read";
  op: "scorecard" | "self" | "sample";
  target?: string;
  since?: string;
  rubric?: string;
  n?: number;
};

const asFeature = (a: EvalRead) => a as unknown as FeatureAction;
const asRead = (a: FeatureAction) => a as unknown as EvalRead;

const offered = (spec: Parameters<typeof runsEvals>[0]) =>
  runsEvals(spec) !== null;

const SINCE = {
  type: "string",
  description: "An ISO date or date-time, or a number of days like 7d",
};
const TARGET = { type: "string", description: "An agent id or team:<id>" };

/** `eval_read` calls other than `list_findings`, from the call's arguments. */
function parseRead(
  name: string,
  op: EvalRead["op"],
  args: Record<string, unknown>,
  own: readonly string[],
): { action: EvalRead } | { error: string } {
  for (const key of own) {
    const v = args[key];
    if (v !== undefined && (typeof v !== "string" || v.trim() === "")) {
      return { error: `${name}'s '${key}' must be a non-empty string` };
    }
  }
  const text = (key: string) => {
    const v = args[key];
    return typeof v === "string" ? v.trim() : undefined;
  };
  const [target, since, rubric] = [
    text("target"),
    text("since"),
    text("rubric"),
  ];
  return {
    action: {
      kind: "eval_read",
      op,
      ...(target && { target }),
      ...(since && { since }),
      ...(rubric && { rubric }),
    },
  };
}

/** `sample_tasks`: a target, an optional `since`, and how many ids (`n`). */
function parseSample(
  args: Record<string, unknown>,
): { action: EvalRead } | { error: string } {
  const { n } = args;
  if (
    n !== undefined &&
    (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_SAMPLE)
  ) {
    return {
      error: `sample_tasks's 'n' must be a whole number from 1 to ${MAX_SAMPLE}`,
    };
  }
  if (typeof args.target !== "string" || args.target.trim() === "") {
    return { error: "sample_tasks needs a non-empty 'target'" };
  }
  const made = parseRead("sample_tasks", "sample", args, ["target", "since"]);
  if ("error" in made) return made;
  return { action: { ...made.action, ...(n !== undefined && { n }) } };
}

const json = (v: unknown) => JSON.stringify(v);

/**
 * What `work` answers for the time `since` names, or the refusal as text; any
 * other error goes through.
 */
function read(
  action: EvalRead,
  ctx: ChainContext,
  work: (since: string | null) => string,
): string {
  try {
    return work(parseSince(action.since, ctx.clock.now()));
  } catch (e) {
    if (e instanceof DomainError) return `error: ${e.message}`;
    throw e;
  }
}

type Spec = {
  name: string;
  description: string;
  properties: Record<string, unknown>;
  required?: string[];
  parse: (
    args: Record<string, unknown>,
  ) => { action: EvalRead } | { error: string };
  execute: FeatureTool["execute"];
};

const tool = (s: Spec): FeatureTool => ({
  name: s.name,
  kind: "eval_read",
  description: s.description,
  inputSchema: {
    type: "object",
    properties: s.properties,
    ...(s.required && { required: s.required }),
  },
  offered,
  toAction(call) {
    const made = s.parse(call.args);
    return "error" in made ? made : { action: asFeature(made.action) };
  },
  term: (action) => ["eval_read", asRead(action).op],
  execute: s.execute,
});

export const GET_SCORECARD: FeatureTool = tool({
  name: "get_scorecard",
  description:
    "Scorecards of agents and teams: success, rating, policy, weeks and versions. Without a target, all of them.",
  properties: { target: TARGET, since: SINCE },
  parse: (a) => parseRead("get_scorecard", "scorecard", a, ["target", "since"]),
  execute: (action, ctx) => {
    const { target } = asRead(action);
    return read(asRead(action), ctx, (since) =>
      json(
        ctx.features.evals.scorecards.getScorecards.execute(
          new GetScorecardsQuery({ ...(target && { target }), since }),
        ),
      ),
    );
  },
});

export const SAMPLE_TASKS: FeatureTool = tool({
  name: "sample_tasks",
  description:
    "Task ids of one agent or team to read for error analysis: weighted to failure signals (failed, cancelled, timed out, stalled, retried, rated below good), a few completed tasks added for contrast, each with its signals. Read one with get_task_trace. Held-out trials are never listed.",
  properties: {
    target: TARGET,
    since: SINCE,
    n: {
      type: "number",
      description: `At most this many ids, 1 to ${MAX_SAMPLE}; ${DEFAULT_SAMPLE} by default`,
    },
  },
  required: ["target"],
  parse: parseSample,
  execute: (action, ctx) => {
    const { target = "", n } = asRead(action);
    return read(asRead(action), ctx, (since) => {
      const sample = ctx.features.evals.scorecards.sampleSignalTasks.execute(
        new SampleSignalTasksQuery(target, since ?? undefined, n),
      );
      return sample === null
        ? `error: no agent or team '${target}'`
        : json(sample);
    });
  },
});

export const GET_SELF_MEASURES: FeatureTool = tool({
  name: "get_self_measures",
  description:
    "How the evals team is doing: share of proposals confirmed, judge agreement, findings that became cases, eval spend per week.",
  properties: { since: SINCE },
  parse: (a) => parseRead("get_self_measures", "self", a, ["since"]),
  execute: (action, ctx) =>
    read(asRead(action), ctx, (since) =>
      json(
        ctx.features.evals.scorecards.getSelfMeasures.execute(
          new GetSelfMeasuresQuery(since ?? undefined),
        ),
      ),
    ),
});
