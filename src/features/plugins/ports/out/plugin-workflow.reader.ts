import type { PluginWorkflow } from "../../domain/model/plugin-workflow.ts";

export interface PluginWorkflowReader {
  /** The workflows of the plugin in `repo`, each as a shape or why not. */
  of(repo: string): readonly PluginWorkflow[];
}
