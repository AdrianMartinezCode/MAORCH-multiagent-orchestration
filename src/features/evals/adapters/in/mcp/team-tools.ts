// The evals team's tools (ADR 0162 §6, E4), offered to agents with `runs_evals`.
// Each is gated by a term the rules match on (the gate decides by the agent's
// role): `eval_read(Op)`. The tools of runs, findings, proposals, reports and
// labels are in adapters/in/turn/. The work itself is in app/self-measures.ts and its
// neighbours; this file wires them to a call.

import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import { LoadTeamsQuery } from "../../../../../core/agent/queries/load-teams/load-teams.query.ts";
import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { ListPluginsQuery } from "../../../../../core/plugin/queries/list-plugins/list-plugins.query.ts";
import type { FeatureAction, FeatureTool } from "../../../../types.ts";
import { runsEvals } from "../../../app/field.ts";
import { scopeOf } from "../../../app/scorecard.ts";
import { readSelfMeasures } from "../../../app/self-measures.ts";
import {
  DEFAULT_SAMPLE,
  MAX_SAMPLE,
  pickSignalTasks,
} from "../../../app/task-sample.ts";
import { parseSince, scorecardsView } from "../../../app/view.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import { scorecardSources, scorecardsInput } from "../../out/fs/scorecards.ts";
import { loadAllCases } from "../../out/system/service.ts";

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
  const text = (key: string) =>
    typeof args[key] === "string" ? (args[key] as string).trim() : undefined;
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

type Spec = {
  name: string;
  description: string;
  properties: Record<string, unknown>;
  required?: string[];
  parse: (
    args: Record<string, unknown>,
  ) => { action: EvalRead } | { error: string };
};

const SPECS: Spec[] = [
  {
    name: "get_scorecard",
    description:
      "Scorecards of agents and teams: success, rating, policy, weeks and versions. Without a target, all of them.",
    properties: { target: TARGET, since: SINCE },
    parse: (a) =>
      parseRead("get_scorecard", "scorecard", a, ["target", "since"]),
  },
  {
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
  },
  {
    name: "get_self_measures",
    description:
      "How the evals team is doing: share of proposals confirmed, judge agreement, findings that became cases, eval spend per week.",
    properties: { since: SINCE },
    parse: (a) => parseRead("get_self_measures", "self", a, ["since"]),
  },
];

/** The ISO time of a `since` argument, or the error text. */
function sinceOf(
  raw: string | undefined,
  nowMs: number,
): { since?: string } | { error: string } {
  try {
    const since = parseSince(raw, nowMs);
    return since === null ? {} : { since };
  } catch (e) {
    if (e instanceof ScorecardsError) return { error: e.message };
    throw e;
  }
}

const json = (v: unknown) => JSON.stringify(v);

/** Whether `target` is an agent id or `team:<id>` that loads. */
function knownTarget({ agents }: ChainContext, target: string): boolean {
  return target.startsWith("team:")
    ? agents.loadTeams
        .execute(new LoadTeamsQuery())
        .teams.some((t) => `team:${t.id}` === target)
    : agents.find.execute(new FindAgentQuery(target)) !== null;
}

function read(action: EvalRead, ctx: ChainContext): string {
  const evals = ctx.store.evals;
  const since = sinceOf(action.since, ctx.clock.now());
  if ("error" in since) return `error: ${since.error}`;
  switch (action.op) {
    case "scorecard":
      try {
        return json(
          scorecardsView(scorecardsInput(scorecardSources(ctx), evals), {
            ...(action.target && { target: action.target }),
            since: since.since ?? null,
          }),
        );
      } catch (e) {
        if (e instanceof ScorecardsError) return `error: ${e.message}`;
        throw e;
      }
    case "sample": {
      const target = action.target ?? "";
      if (!knownTarget(ctx, target)) {
        return `error: no agent or team '${target}'`;
      }
      return json(
        pickSignalTasks(
          ctx.store.scorecardFacts.facts(scopeOf(target), since.since),
          action.n ?? DEFAULT_SAMPLE,
        ),
      );
    }
    case "self":
      return json(
        readSelfMeasures(
          {
            store: evals,
            cases: () =>
              loadAllCases(
                ctx.projectRoot,
                ctx.listPlugins.execute(new ListPluginsQuery()).plugins,
              ).cases,
          },
          since,
        ),
      );
  }
}

/** The evals team's reads that are not findings or reports. */
export const EVALS_TEAM_TOOLS: FeatureTool[] = SPECS.map((s) => ({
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
  execute: (action, ctx) => read(asRead(action), ctx),
}));
