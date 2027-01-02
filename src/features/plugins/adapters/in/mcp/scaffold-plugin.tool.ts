import type { ExternalTool } from "../../../../types.ts";
import { SCAFFOLD_PLUGIN_SPEC, scaffoldQuery } from "./plugin.args.ts";

export const SCAFFOLD_PLUGIN_TOOL: ExternalTool = {
  ...SCAFFOLD_PLUGIN_SPEC,
  call: async (deps, _caller, args) =>
    deps.features.plugins.scaffoldPlugin.execute(scaffoldQuery(args)),
};
