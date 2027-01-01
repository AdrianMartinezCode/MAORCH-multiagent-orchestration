// What agents and the human see of workflows (ADR 0108) as a feature module
// (ADR 0135). The workflow library (load, resolve, router, list, runs, kinds)
// stays in core: core views read it too.
import { WORKFLOWS_CLI } from "../../adapters/in/cli/workflow/workflow.commands.ts";
import { workflowRoutes } from "../../adapters/in/http/workflow/workflow.routes.ts";
import { defineFeature } from "../adapter-types.ts";
import { WORKFLOWS_TOOLS } from "./app/tool.ts";

export const workflows = defineFeature({
  id: "workflows",
  tools: WORKFLOWS_TOOLS,
  // The workflows it may start, read from the folders when its spec is loaded (ADR 0108).
  context: (spec) => spec.workflowContext ?? "",
  cli: WORKFLOWS_CLI,
  routes: workflowRoutes,
});
