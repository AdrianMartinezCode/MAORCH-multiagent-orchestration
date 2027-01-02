// `status`: one run as lines, the runs of this task, or one step whole. What the
// caller may not see does not exist for it.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { RunNotFoundError } from "../../../domain/errors/run-not-found.error.ts";
import {
  runLine,
  statusLines,
  type Viewer,
} from "../../../domain/model/run-status.ts";
import { GetRunQuery } from "../../../queries/get-run/get-run.query.ts";
import { ListRunsQuery } from "../../../queries/list-runs/list-runs.query.ts";
import { ReadStepQuery } from "../../../queries/read-step/read-step.query.ts";
import { requesterOf } from "./actor.args.ts";
import type { Values, Verb } from "./verb.args.ts";

const SHOWN = 10;

/** One part of a step, with the call that gets the next. */
function step(values: Values, ctx: ChainContext): string {
  const { run, node, item, execution, part = 1 } = values;
  const { actor, task } = requesterOf(ctx);
  const parts = ctx.features.runs.readStep.execute(
    new ReadStepQuery(run as string, actor.agent, task, {
      ...(node !== undefined && { node }),
      ...(item !== undefined && { item }),
      ...(execution !== undefined && { execution }),
    }),
  );
  const text = parts[part - 1];
  if (text === undefined) {
    return `The answer has ${parts.length} ${parts.length === 1 ? "part" : "parts"}.`;
  }
  if (parts.length === 1) return text;
  const args = [
    'action: "status"',
    `run: "${run}"`,
    `node: "${node}"`,
    ...(item === undefined ? [] : [`item: ${item}`]),
    ...(execution === undefined ? [] : [`execution: ${execution}`]),
    `part: ${part + 1}`,
  ];
  const next =
    part < parts.length
      ? ` Next: \`workflow\` (${args.map((a) => `\`${a}\``).join(", ")}).`
      : "";
  return `${text}\nPart ${part} of ${parts.length}.${next}`;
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
      description: "status with node: which part of a long answer",
    },
  },
  problems({ run, node, item, execution, part }) {
    const more = [item, execution, part].some((v) => v !== undefined);
    if (node === undefined) {
      return more ? ["`item`, `execution` and `part` go with `node`."] : [];
    }
    return run === undefined ? ["`node` goes with `run`."] : [];
  },
  run(values, ctx) {
    const { run, node } = values;
    if (node !== undefined) return step(values, ctx);
    const { actor, task } = requesterOf(ctx);
    const viewer: Viewer = { agent: actor.agent, ...(task && { task }) };
    const { get, list } = ctx.features.runs;
    if (run !== undefined) {
      const look = (id: string) =>
        get.execute(new GetRunQuery(id, actor.agent, task));
      try {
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
    const found = task
      ? list.execute(new ListRunsQuery(actor.agent, { task }, SHOWN, task))
      : { runs: [], more: 0 };
    if (found.runs.length === 0) return "This task has no runs.";
    return [
      "Runs of this task, newest first:",
      ...found.runs.map((entry) => runLine(entry, viewer, true)),
      ...(found.more > 0 ? [`and ${found.more} more.`] : []),
    ].join("\n");
  },
};
