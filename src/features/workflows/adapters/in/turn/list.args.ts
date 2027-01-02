// `list`: the shapes the task can see, recommended ones first. Short: a model
// pays for this text on every call.

import { recommendedShapes } from "../../../../../core/workflow/domain/model/recommended-shapes.ts";
import { GRAPH_CAPS } from "../../../domain/model/graph.ts";
import type { ShapeListing } from "../../../domain/model/shape-request.ts";
import { ListShapesQuery } from "../../../queries/list-shapes/list-shapes.query.ts";
import { contentOf, requesterOf } from "./actor.args.ts";
import type { Verb } from "./verb.args.ts";

const SHOWN = 20;

const rank = ({ scope }: ShapeListing): number =>
  scope.startsWith("project:") ? 0 : scope === "global" ? 1 : 2;

type Parameter = { name: string; type: string; default?: unknown };
type Limits = { budget_usd?: number; max_executions?: number; hours?: number };

export const LIST: Verb = {
  name: "list",
  fields: {
    query: { type: "text", description: "list: words to look for" },
  },
  run({ query }, ctx) {
    const by = requesterOf(ctx);
    const all = ctx.features.shapes.list.execute(new ListShapesQuery(by.actor));
    const names = (ctx.spec.workflows ?? []).map((w) => w.name);
    const named = new Set(recommendedShapes(all, ctx.spec.id, names));
    const recommended = (s: ShapeListing) => named.has(s);
    const needle = query?.toLowerCase() ?? "";
    const found = all
      .filter((s) =>
        [s.name, s.title, s.description, s.whenToUse].some((text) =>
          text.toLowerCase().includes(needle),
        ),
      )
      .sort(
        (a, b) =>
          Number(recommended(b)) - Number(recommended(a)) ||
          rank(a) - rank(b) ||
          a.name.localeCompare(b.name) ||
          // A kept shape comes before the copy that a task made of it.
          Number(a.lifetime === "ephemeral") -
            Number(b.lifetime === "ephemeral") ||
          a.id.localeCompare(b.id),
      );
    if (found.length === 0) {
      return query
        ? `No shape matches \`${query}\`.`
        : "No shapes; draw your own graph.";
    }
    const entries = found.slice(0, SHOWN).map((s) => {
      const head = [
        `- \`${s.ref}\`${recommended(s) ? " (recommended)" : ""}: ${s.title}`,
        `  when: ${s.whenToUse}`,
        `  not for: ${s.notFor}`,
      ];
      // A shape that no longer reads has no parameters to show.
      if (!s.parameters) return [...head, "  it no longer reads"].join("\n");
      const { content } = contentOf(ctx, by, s.id);
      const {
        parameters = [],
        limits = {},
      }: { parameters?: Parameter[]; limits?: Limits } = content;
      const takes = parameters.map((p) => {
        const fallback =
          p.default === undefined
            ? ""
            : `, default ${JSON.stringify(p.default)}`;
        return `${p.name} (${p.type}${fallback})`;
      });
      const cost = [
        ...(limits.budget_usd ? [`$${limits.budget_usd}`] : []),
        `${limits.max_executions ?? GRAPH_CAPS.executions} executions`,
        ...(limits.hours ? [`${limits.hours} hours`] : []),
      ];
      return [
        ...head,
        ...(takes.length > 0 ? [`  parameters: ${takes.join(", ")}`] : []),
        `  at most ${cost.join(", ")}`,
      ].join("\n");
    });
    const more = found.length - entries.length;
    return [
      ...entries,
      ...(more > 0 ? [`and ${more} more; narrow with \`query\`.`] : []),
    ].join("\n");
  },
};
