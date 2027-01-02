// `status`: one run as lines, the runs of this task, or one step whole. What the
// caller may not see does not exist for it.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { ListOpenedTasksQuery } from "../../../../../core/task/queries/list-opened-tasks/list-opened-tasks.query.ts";
import { RunNotFoundError } from "../../../domain/errors/run-not-found.error.ts";
import {
  runLine,
  statusLines,
  type Viewer,
} from "../../../domain/model/run-status.ts";
import { jsonParts } from "../../../domain/model/step-read.ts";
import { GetRunQuery } from "../../../queries/get-run/get-run.query.ts";
import { ListRunsQuery } from "../../../queries/list-runs/list-runs.query.ts";
import { ReadStepQuery } from "../../../queries/read-step/read-step.query.ts";
import { requesterOf } from "./actor.args.ts";
import type { Values, Verb } from "./verb.args.ts";

const SHOWN = 10;

/** One part of a long answer, with the call that gets the next. */
function onePart(
  parts: readonly string[],
  part: number,
  args: readonly string[],
  note = "",
): string {
  const text = parts[part - 1];
  if (text === undefined) {
    return `The answer has ${parts.length} ${parts.length === 1 ? "part" : "parts"}.`;
  }
  if (parts.length === 1) return text;
  const call = ['action: "status"', ...args, `part: ${part + 1}`];
  const next =
    part < parts.length
      ? ` Next: \`workflow\` (${call.map((a) => `\`${a}\``).join(", ")}).`
      : "";
  return `${text}\nPart ${part} of ${parts.length}.${note}${next}`;
}

/** The tasks opened for this conversation for its agent, newest first. */
const openedHere = (ctx: ChainContext): string[] =>
  ctx.features.runs.opened
    .execute(new ListOpenedTasksQuery(ctx.trigger.thread))
    .filter((t) => t.agent === ctx.spec.id)
    .map((t) => t.id)
    .reverse();

const runsOf = (ctx: ChainContext, task: string) =>
  ctx.features.runs.list.execute(
    new ListRunsQuery(ctx.spec.id, { task }, SHOWN, task),
  );

/**
 * Who looks, and from which task: a thread that is no task looks from the task
 * that was opened for it and holds `run`.
 */
function lookingAt(ctx: ChainContext, run: unknown) {
  const { actor, task } = requesterOf(ctx);
  const from =
    task ??
    openedHere(ctx).find((id) =>
      runsOf(ctx, id).runs.some((entry) => entry.id === run),
    );
  return { actor, task: from };
}

/** What one step returned. */
function step(values: Values, ctx: ChainContext): string {
  const { run, node, item, execution, part = 1 } = values;
  const { actor, task } = lookingAt(ctx, run);
  const parts = ctx.features.runs.readStep.execute(
    new ReadStepQuery(run as string, actor.agent, task, {
      ...(node !== undefined && { node }),
      ...(item !== undefined && { item }),
      ...(execution !== undefined && { execution }),
    }),
  );
  return onePart(parts, part, [
    `run: "${run}"`,
    `node: "${node}"`,
    ...(item === undefined ? [] : [`item: ${item}`]),
    ...(execution === undefined ? [] : [`execution: ${execution}`]),
  ]);
}

/** The graph that the run follows now, as the JSON that `revise` takes. */
function presentGraph(values: Values, ctx: ChainContext): string {
  const { run, part = 1 } = values;
  const { actor, task } = lookingAt(ctx, run);
  const { revisions } = ctx.features.runs.get.execute(
    new GetRunQuery(run as string, actor.agent, task),
  );
  return onePart(
    jsonParts(JSON.stringify(revisions.at(-1)?.json)),
    part,
    [`run: "${run}"`, "graph: true"],
    " Join the parts with nothing between them.",
  );
}

export const STATUS: Verb = {
  name: "status",
  fields: {
    // `run`, `node` and `item` are said once, by `decide`.
    run: { type: "text", description: "" },
    node: { type: "text", description: "" },
    item: { type: "count", description: "" },
    execution: {
      type: "count",
      description:
        "status with node: which execution of the step, the last by default",
    },
    part: {
      type: "count",
      description: "status with node or graph: which part of a long answer",
    },
    // A flag here, a graph in `check`, which says what the field is.
    graph: { type: "flag", description: "" },
  },
  problems({ run, node, item, execution, part, graph }) {
    const ofStep = [item, execution].some((v) => v !== undefined);
    if (graph) {
      if (node !== undefined || ofStep) {
        return ["`graph` does not go with `node`, `item` or `execution`."];
      }
      return run === undefined ? ["`graph` goes with `run`."] : [];
    }
    if (node === undefined) {
      return ofStep || part !== undefined
        ? ["`item`, `execution` and `part` go with `node`."]
        : [];
    }
    return run === undefined ? ["`node` goes with `run`."] : [];
  },
  run(values, ctx) {
    const { run, node, graph } = values;
    if (node !== undefined) return step(values, ctx);
    const { actor, task } = lookingAt(ctx, run);
    const viewer: Viewer = { agent: actor.agent, ...(task && { task }) };
    const { get } = ctx.features.runs;
    if (run !== undefined) {
      const look = (id: string) =>
        get.execute(new GetRunQuery(id, actor.agent, task));
      try {
        if (graph) return presentGraph(values, ctx);
        const record = look(run);
        const nested = record.nested
          .filter((n) => n.status === "open")
          .map((n) => look(n.id));
        return statusLines(record, nested, viewer).join("\n");
      } catch (e) {
        // An agent on a step of the run is told what it may read.
        if (e instanceof RunNotFoundError) return step(values, ctx);
        throw e;
      }
    }
    // Without a run, `task` is that of the thread, if it is one.
    const own = requesterOf(ctx).task;
    const pages = (own ? [own] : openedHere(ctx)).map((id) => runsOf(ctx, id));
    const runs = pages.flatMap((page) => page.runs);
    const more =
      pages.reduce((sum, page) => sum + page.more, 0) +
      Math.max(0, runs.length - SHOWN);
    if (runs.length === 0) return "This task has no runs.";
    return [
      own
        ? "Runs of this task, newest first:"
        : "Runs started from this conversation, newest first:",
      ...runs.slice(0, SHOWN).map((entry) => runLine(entry, viewer, !!own)),
      ...(more > 0 ? [`and ${more} more.`] : []),
    ].join("\n");
  },
};
