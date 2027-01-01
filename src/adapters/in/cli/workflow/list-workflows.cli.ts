import { DEFAULT_KIND } from "../../../../core/workflow/domain/model/kinds/workflow-kind.ts";
import { ListWorkflowsQuery } from "../../../../core/workflow/queries/list-workflows/list-workflows.query.ts";
import type { CliCommand } from "../../../../features/adapter-types.ts";

/**
 * `pnpm cli workflows [--json]`: every workflow folder (shared, agent, team)
 * with its owner, files, sub-workflows and who attaches it, folders that fail
 * to load, and attached names that resolve nowhere (ADR 0108). It only reports.
 */
export const listWorkflowsCli: CliCommand = {
  name: "workflows",
  usage:
    "workflows [--json]                      workflow folders (owner, files), who attaches them, errors",
  run: (ctx) => {
    const listing = ctx.workflowViews.listWorkflows.execute(
      new ListWorkflowsQuery(),
    );
    // The command says nothing of runs, which only the page shows.
    const list = listing.workflows.map(({ runs, running, ...entry }) => entry);
    const errors = listing.errors.map(({ file, message }) => ({
      file,
      message,
    }));
    const { unresolved } = listing;
    if (ctx.json) {
      ctx.out(JSON.stringify({ workflows: list, errors, unresolved }, null, 2));
      return;
    }
    if (list.length === 0) ctx.out("workflows: none");
    for (const w of list) {
      const owner = w.ownerId ? `${w.owner} ${w.ownerId}` : w.owner;
      // A kind other than the default reads as words: `(verification loop)`.
      const kind =
        w.kind && w.kind !== DEFAULT_KIND
          ? ` (${w.kind.replaceAll("-", " ")})`
          : "";
      ctx.out(`${w.name}${kind}  (${owner})`);
      if (w.description !== undefined) {
        ctx.out(`  ${w.description}`);
        ctx.out(`  ${w.files} files, ${w.subWorkflows} sub-workflows`);
      }
      ctx.out(
        `  attached by: ${w.attachedBy.length > 0 ? w.attachedBy.join(", ") : "none"}`,
      );
    }
    if (errors.length > 0) {
      ctx.out("broken:");
      for (const e of errors) ctx.out(`  ${e.message}`);
    }
    if (unresolved.length > 0) {
      ctx.out("not found:");
      for (const u of unresolved) ctx.out(`  ${u.by} names "${u.name}"`);
    }
  },
};
