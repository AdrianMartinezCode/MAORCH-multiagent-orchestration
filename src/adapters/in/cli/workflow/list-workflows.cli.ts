import { ListWorkflowsQuery } from "../../../../core/workflow/queries/list-workflows/list-workflows.query.ts";
import type { CliCommand } from "../../../../features/adapter-types.ts";

/**
 * `pnpm cli workflows [--json]`: every shape in use or that has run, with who
 * recommends it, the names that only old runs have, and the names in a
 * `workflows:` that no shape has. It only reports; `shapes` has the rest.
 */
export const listWorkflowsCli: CliCommand = {
  name: "workflows",
  usage:
    "workflows [--json]                      workflow shapes by name, who recommends them, names no shape has",
  run: (ctx) => {
    const { workflows, unresolved } = ctx.workflowViews.listWorkflows.execute(
      new ListWorkflowsQuery(),
    );
    // The command says nothing of runs, which only the page shows.
    const list = workflows.map(({ runs, running, ...entry }) => entry);
    if (ctx.json) {
      ctx.out(JSON.stringify({ workflows: list, unresolved }, null, 2));
      return;
    }
    if (list.length === 0) ctx.out("workflows: none");
    for (const w of list) {
      const owner = w.ownerId ? `${w.owner} ${w.ownerId}` : w.owner;
      ctx.out(`${w.name}  (${owner})`);
      if (w.description === undefined) {
        ctx.out("  not in use: only its old runs are left");
      } else {
        ctx.out(`  ${w.description}`);
        ctx.out(`  ${w.steps} steps`);
      }
      ctx.out(
        `  attached by: ${w.attachedBy.length > 0 ? w.attachedBy.join(", ") : "none"}`,
      );
    }
    if (unresolved.length > 0) {
      ctx.out("not found:");
      for (const u of unresolved) ctx.out(`  ${u.by} names "${u.name}"`);
    }
  },
};
