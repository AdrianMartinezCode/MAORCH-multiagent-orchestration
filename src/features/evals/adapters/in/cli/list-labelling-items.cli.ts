// `pnpm cli evals labelling`: the judged items and their automatic labelling.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { WEEKLY_CAP_USD } from "../../../domain/model/judge-week.ts";
import {
  isLabellingState,
  LABELLING_STATES,
  type LabellingView,
  MAX_LABELLING_LIMIT,
} from "../../../domain/model/labelling-item.ts";
import { ListLabellingItemsQuery } from "../../../queries/list-labelling-items/list-labelling-items.query.ts";
import { labellingSettingsLine } from "./change-labelling-settings.cli.ts";
import { type Ctx, one } from "./flags.cli.ts";

/** How far the weekly judging is, on one line. */
function judgingLine(j: NonNullable<LabellingView["judging"]>): string {
  const next = `next starts ${j.nextAt}`;
  if (j.week === null) return `no week judged yet; ${next}`;
  const verb = j.finished ? "judged" : "judging";
  const capped = j.capped ? `, stopped at the $${WEEKLY_CAP_USD} cap` : "";
  return `${verb} week ${j.week}: ${j.done} of ${j.items} done, ${j.failed} failed${capped}; ${next}`;
}

/** The labelling view as text: the settings, the counts, then one line per item. */
function labellingLines(view: LabellingView): string[] {
  return [
    `${labellingSettingsLine(view.settings)}, spent today $${view.today.spentUsd.toFixed(2)}`,
    Object.entries(view.counts)
      .map(([state, n]) => `${state} ${n}`)
      .join(", "),
    ...(view.judging ? [judgingLine(view.judging)] : []),
    ...view.items.map((i) =>
      [
        i.taskId.padEnd(12),
        i.rubric.padEnd(16),
        i.state.padEnd(11),
        i.label ? `${i.label.verdict} by ${i.label.by}` : "",
        i.reason ?? "",
        i.state === "working" ? `task ${i.labelTaskId}` : "",
        i.error ?? "",
      ]
        .filter((part) => part !== "")
        .join(" ")
        .trimEnd(),
    ),
  ];
}

export async function labellingList(ctx: Ctx): Promise<number> {
  const state = one(ctx.flags, "state");
  if (state !== undefined && !isLabellingState(state)) {
    throw new UsageError(
      `--state must be one of ${LABELLING_STATES.join(", ")}, got '${state}'`,
    );
  }
  const { features } = await ctx.taskDeps();
  const view = features.evals.labelling.listLabellingItems.execute(
    new ListLabellingItemsQuery({
      ...(state !== undefined && { state }),
      limit: MAX_LABELLING_LIMIT,
    }),
  );
  if (ctx.json) {
    ctx.out(JSON.stringify(view, null, 2));
    return 0;
  }
  for (const line of labellingLines(view)) ctx.out(line);
  const total = state
    ? view.counts[state]
    : Object.values(view.counts).reduce((a, b) => a + b, 0);
  if (total > view.items.length) {
    ctx.out(`${total - view.items.length} more not shown`);
  }
  return 0;
}
