// `persist`: an ephemeral shape, by id, kept beyond its task.

import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { PersistShapeCommand } from "../../../commands/persist-shape/persist-shape.command.ts";
import {
  contentOf,
  drawn,
  scopeFor,
  textsInFull,
  told,
  writerOf,
} from "./actor.args.ts";
import { GET } from "./get.args.ts";
import { scopeProblems, type Values, type Verb } from "./verb.args.ts";

function write(values: Values, ctx: ChainContext, dryRun: boolean) {
  const by = writerOf(ctx, "persist");
  const scope = scopeFor(by, values.scope);
  const made = told(() =>
    ctx.features.shapes.persist.execute(
      new PersistShapeCommand(
        // A wider scope is the gate's to allow.
        { ...by, approved: true },
        String(values.shape),
        values.name,
        scope,
        dryRun,
      ),
    ),
  );
  return { by, made };
}

export const PERSIST: Verb = {
  name: "persist",
  fields: {
    shape: GET.fields.shape as Verb["fields"][string],
    name: {
      type: "text",
      description: "persist: its name, if not the one it has",
    },
    scope: {
      type: "text",
      description:
        "a persistent shape's `project` (default), `global` or `plugin:<id>`; the last two need the human's approval",
    },
  },
  problems: ({ scope }) => scopeProblems(scope),
  prepare(values, ctx) {
    const { by, made } = write(values, ctx, true);
    // The approval is for what the shape holds now, not for its id.
    const held = contentOf(ctx, by, String(values.shape));
    return {
      reach: made.scope === `project:${by.actor.project}` ? "project" : "wide",
      content: { scope: made.scope, name: made.name, graph: held.content },
      shown: {
        title: made.title,
        scope: made.scope,
        name: made.name,
        graph: drawn(held.content),
      },
      whole: { texts: textsInFull(held.content) },
    };
  },
  run(values, ctx) {
    const { made } = write(values, ctx, false);
    return `Persisted \`${made.name}\` in scope \`${made.scope}\`, version ${made.version}. Name it \`${made.name}\` to start it.`;
  },
};
