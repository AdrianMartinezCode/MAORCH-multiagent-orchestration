// `define`: a new shape, or with `shape` and `version` the next version of one.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { ChangeShapeCommand } from "../../../commands/change-shape/change-shape.command.ts";
import { DefineShapeCommand } from "../../../commands/define-shape/define-shape.command.ts";
import type { Shape } from "../../../domain/model/shape.ts";
import {
  drawn,
  scopeFor,
  textsInFull,
  told,
  writerOf,
} from "./actor.args.ts";
import { CHECK } from "./check.args.ts";
import { GET } from "./get.args.ts";
import { scopeProblems, type Values, type Verb } from "./verb.args.ts";

function write(values: Values, ctx: ChainContext, dryRun: boolean) {
  const { graph, shape, version, persistent, scope } = values;
  const by = writerOf(ctx, "define");
  const { shapes } = ctx.features;
  if (shape !== undefined) {
    const made = told(() =>
      shapes.change.execute(
        new ChangeShapeCommand(by, shape, Number(version), graph, dryRun),
      ),
    );
    return { by, made };
  }
  const chosen = persistent ? scopeFor(by, scope) : undefined;
  const made = told(() =>
    shapes.define.execute(
      new DefineShapeCommand(
        // A wider scope is the gate's to allow.
        { ...by, approved: true },
        graph,
        persistent ? "persistent" : "ephemeral",
        chosen,
        dryRun,
      ),
    ),
  );
  return { by, made };
}

/** How the answer names the shape, and how it is named to start it. */
const named = ({ lifetime, id, name, version, scope }: Shape) =>
  lifetime === "ephemeral"
    ? `the ephemeral shape \`${name}\` as \`${id}\`, version ${version}. Only this tree of tasks sees it; name it by that id to start it.`
    : `\`${name}\` in scope \`${scope}\`, version ${version}. Name it \`${name}\` to start it.`;

export const DEFINE: Verb = {
  name: "define",
  fields: {
    graph: CHECK.fields.graph as Verb["fields"][string],
    persistent: {
      type: "flag",
      description: "define: keep it beyond this task (default false)",
    },
    scope: {
      type: "text",
      description:
        "a persistent shape's `project` (default), `global` or `plugin:<id>`; the last two need the human's approval",
    },
    // Said once, by `get`; a new shape has none.
    shape: { type: "text", description: "" },
    version: GET.fields.version as Verb["fields"][string],
  },
  problems({ shape, version, persistent, scope }) {
    return [
      ...scopeProblems(scope),
      ...((shape === undefined) !== (version === undefined)
        ? ["A new version needs both `shape` and `version`."]
        : []),
      ...(shape !== undefined &&
      (persistent !== undefined || scope !== undefined)
        ? [
            "A new version keeps its lifetime and scope: leave `persistent` and `scope` out.",
          ]
        : []),
      ...(shape === undefined && scope !== undefined && !persistent
        ? ["`scope` goes with `persistent: true`."]
        : []),
    ];
  },
  prepare(values, ctx) {
    const { by, made } = write(values, ctx, true);
    const wide =
      values.shape === undefined &&
      made.lifetime === "persistent" &&
      made.scope !== `project:${by.actor.project}`;
    return {
      reach:
        made.lifetime === "ephemeral" ? "ephemeral" : wide ? "wide" : "project",
      content: { scope: made.scope, graph: values.graph },
      shown: {
        title: made.title,
        scope: made.scope,
        name: made.name,
        graph: drawn(values.graph),
      },
      whole: { texts: textsInFull(values.graph) },
    };
  },
  run(values, ctx) {
    return `Defined ${named(write(values, ctx, false).made)}`;
  },
};
