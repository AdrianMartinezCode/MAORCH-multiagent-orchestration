// `check`: a `define` that stores nothing.

import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { DefineShapeCommand } from "../../../commands/define-shape/define-shape.command.ts";
import { ShapeRefusedError } from "../../../domain/errors/shape-refused.error.ts";
import { type Graph, OWNER } from "../../../domain/model/graph.ts";
import { maxExecutionsOf } from "../../../domain/model/run.ts";
import { drawn, lines, requesterOf } from "./actor.args.ts";
import type { Verb } from "./verb.args.ts";

/** Only a Claude agent's runner takes an effort. */
function warnings(graph: Graph, ctx: ChainContext): string[] {
  return graph.nodes.flatMap((node) => {
    if (node.kind !== "agent" || !node.effort) return [];
    if (typeof node.agent !== "string") return [];
    const id = node.agent === OWNER ? ctx.spec.id : node.agent;
    const spec = ctx.agents.find.execute(new FindAgentQuery(id));
    return !spec || spec.route === "claude-code"
      ? []
      : [
          `node ${node.id}: \`${id}\` runs on a runner that ignores \`effort\`; leave it out.`,
        ];
  });
}

export const CHECK: Verb = {
  name: "check",
  fields: {
    graph: {
      type: "graph",
      description:
        "check, define, start: the whole shape as one object: name, title, description, when_to_use, not_for, start, nodes, edges, and parameters and limits when it has them; start with `shape` takes only the graph part; status: `true`, for the graph that the run follows now",
      required: true,
    },
  },
  run({ graph }, ctx) {
    const by = requesterOf(ctx);
    try {
      const shape = ctx.features.shapes.define.execute(
        new DefineShapeCommand(by, graph, "ephemeral", undefined, true),
      );
      const warned = warnings(shape.graph, ctx);
      return [
        "No problems.",
        drawn(graph),
        `It takes at most ${maxExecutionsOf(shape.graph)} executions.`,
        ...(warned.length > 0 ? ["Warnings:", ...warned] : []),
      ].join("\n");
    } catch (e) {
      if (!(e instanceof ShapeRefusedError)) throw e;
      return lines(e.problems);
    }
  },
};
