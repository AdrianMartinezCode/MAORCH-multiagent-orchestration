import type { PluginWorkflow } from "../../../domain/model/plugin-workflow.ts";

/** `workflow <name>: shape <ref>`, or why there is no shape. */
export function pluginWorkflowLine({
  name,
  shape,
  problems,
}: PluginWorkflow): string {
  if (shape !== null) return `workflow ${name}: shape ${shape}`;
  const why = problems.map((p) => `${p.at}: ${p.problem}`).join(" ");
  return `workflow ${name}: no shape: ${why}`;
}
