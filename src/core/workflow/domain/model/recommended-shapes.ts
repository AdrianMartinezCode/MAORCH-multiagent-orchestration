// Which shapes the `workflows:` of agents and teams mean (decision 4 of
// docs/plan/workflow-graphs/w7-cutover.md). A name no shape has is told, never
// an error that stops an agent.

import { pluginOf, qualify } from "../../../plugin/domain/model/plugin-id.ts";

/**
 * The shape that `name` means in the file of `owner`, an agent's or a team's
 * id. A plugin may leave out its prefix: its own shape comes before core's.
 */
function shapeMeant(
  name: string,
  owner: string,
  shapes: ReadonlySet<string>,
): string {
  const own = qualify(pluginOf(owner), name);
  return shapes.has(own) ? own : name;
}

/** The shapes that `names` in the file of `owner` mean, in the order of `shapes`. */
export function recommendedShapes<S extends { readonly name: string }>(
  shapes: readonly S[],
  owner: string,
  names: readonly string[],
): S[] {
  const known = new Set(shapes.map((s) => s.name));
  const meant = new Set(names.map((name) => shapeMeant(name, owner, known)));
  return shapes.filter((s) => meant.has(s.name));
}

/** A shape's name with the agent or team whose `workflows:` gives it. */
export type Attachment = { readonly by: string; readonly name: string };

/**
 * What every agent and team names, agents first: the names that `shapes` holds,
 * and as `unresolved` the others. A team's names are the team's alone.
 */
export function attachments(
  agents: readonly {
    readonly id: string;
    readonly spec?: {
      readonly workflows?: readonly {
        readonly name: string;
        readonly from: "agent" | "team";
      }[];
    };
  }[],
  teams: readonly {
    readonly id: string;
    readonly workflowNames: readonly string[];
  }[],
  shapes: readonly string[],
): { attached: Attachment[]; unresolved: Attachment[] } {
  const known = new Set(shapes);
  const all = [
    ...agents.map(({ id, spec }) => ({
      kind: "agent",
      id,
      names: (spec?.workflows ?? [])
        .filter((w) => w.from === "agent")
        .map((w) => w.name),
    })),
    ...teams.map((t) => ({ kind: "team", id: t.id, names: t.workflowNames })),
  ].flatMap(({ kind, id, names }) =>
    names.map((name) => ({
      by: `${kind}:${id}`,
      name: shapeMeant(name, id, known),
    })),
  );
  return {
    attached: all.filter((a) => known.has(a.name)),
    unresolved: all.filter((a) => !known.has(a.name)),
  };
}
