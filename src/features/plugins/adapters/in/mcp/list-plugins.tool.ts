import type { ExternalTool } from "../../../../types.ts";
import { ListRegisteredPluginsQuery } from "../../../queries/list-registered-plugins/list-registered-plugins.query.ts";
import { LIST_PLUGINS_SPEC, requireRegistry } from "./plugin.args.ts";

export const LIST_PLUGINS_TOOL: ExternalTool = {
  ...LIST_PLUGINS_SPEC,
  call: async (deps) => ({
    plugins: requireRegistry(
      deps.features.plugins,
    ).listRegisteredPlugins.execute(new ListRegisteredPluginsQuery()),
  }),
};
