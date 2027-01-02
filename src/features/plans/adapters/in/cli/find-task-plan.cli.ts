import type { CommandContext } from "../../../../../adapters/in/cli/command-context.ts";
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { FindTaskPlanQuery } from "../../../queries/find-task-plan/find-task-plan.query.ts";

/** `pnpm cli plan <task_id> [--json]` (ADR 0120): exit 1 when the task has no plan. */
export const PLANS_CLI: CliCommand[] = [
  {
    name: "plan",
    usage:
      "plan <task_id> [--json]                 the stored plan of an old adaptive run: steps, status, agents, revisions",
    run: (ctx, rest) => {
      const [taskId] = rest;
      if (!taskId || rest.length > 1) {
        throw new UsageError("plan needs <task_id>");
      }
      if (!plan(ctx, taskId, ctx.json)) {
        ctx.err(`no plan for ${taskId}`);
        return 1;
      }
      return 0;
    },
  },
];

/**
 * Prints the stored plan of an old adaptive workflow run (ADR 0120), as
 * `GET /api/tasks/:id/plan` returns it. False when the task has no plan.
 */
function plan(
  ctx: Pick<CommandContext, "features" | "out">,
  taskId: string,
  json: boolean,
) {
  const view = ctx.features.plans.findTaskPlan.execute(
    new FindTaskPlanQuery(taskId),
  );
  if (!view) return false;
  if (json) {
    ctx.out(JSON.stringify(view, null, 2));
    return true;
  }
  const approved =
    view.approvedVersion !== undefined ? ` (v${view.approvedVersion})` : "";
  ctx.out(`plan for ${view.task}`);
  ctx.out(`  workflow: ${view.workflow}`);
  ctx.out(`  version: ${view.version}`);
  ctx.out(`  size: ${view.size}`);
  ctx.out(`  approval: ${view.approval}${approved}`);
  ctx.out(`  rationale: ${view.rationale}`);
  ctx.out(`steps (${view.done}/${view.total} done):`);
  for (const s of view.steps) {
    const deps = s.dependsOn.length > 0 ? s.dependsOn.join(", ") : "none";
    ctx.out(
      `  ${s.id}  ${s.status}  agent ${s.agent ?? "not named"}  depends on ${deps}`,
    );
  }
  ctx.out("revisions:");
  for (const r of view.revisions) {
    ctx.out(`  v${r.version}  ${r.reason ?? "first plan"}`);
  }
  return true;
}
