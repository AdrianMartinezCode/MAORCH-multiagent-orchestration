import type { ExternalTool } from "../../../../types.ts";
import { ValidatePluginQuery } from "../../../queries/validate-plugin/validate-plugin.query.ts";
import { requireRegistry, validateTarget } from "./plugin.args.ts";
import { VALIDATE_PLUGIN_SPEC } from "./specs.ts";

export const VALIDATE_PLUGIN_TOOL: ExternalTool = {
  ...VALIDATE_PLUGIN_SPEC,
  call: async (deps, _caller, args) => {
    const target = validateTarget(args);
    return requireRegistry(deps.features.plugins).validatePlugin.execute(
      new ValidatePluginQuery(target),
    );
  },
};
