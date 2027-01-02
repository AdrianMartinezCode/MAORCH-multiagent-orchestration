// `status`: one run as lines, or the runs of this task. What the caller may not
// see does not exist for it.

import {
  runLine,
  statusLines,
  type Viewer,
} from "../../../domain/model/run-status.ts";
import { GetRunQuery } from "../../../queries/get-run/get-run.query.ts";
import { ListRunsQuery } from "../../../queries/list-runs/list-runs.query.ts";
import { requesterOf } from "./actor.args.ts";
import type { Verb } from "./verb.args.ts";

const SHOWN = 10;

export const STATUS: Verb = {
  name: "status",
  // Said once, by `decide`.
  fields: { run: { type: "text", description: "" } },
  run({ run }, ctx) {
    const { actor, task } = requesterOf(ctx);
    const viewer: Viewer = { agent: actor.agent, ...(task && { task }) };
    const { get, list } = ctx.features.runs;
    if (run !== undefined) {
      const look = (id: string) =>
        get.execute(new GetRunQuery(id, actor.agent, task));
      const record = look(run);
      const nested = record.nested
        .filter((n) => n.status === "open")
        .map((n) => look(n.id));
      return statusLines(record, nested, viewer).join("\n");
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
