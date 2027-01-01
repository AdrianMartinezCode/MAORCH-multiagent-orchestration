import type { ExternalTool } from "../../../../types.ts";
import { ListRegisteredPluginsQuery } from "../../../queries/list-registered-plugins/list-registered-plugins.query.ts";
import { requireRegistry } from "./plugin.args.ts";
import { LIST_PLUGINS_SPEC } from "./specs.ts";

export const LIST_PLUGINS_TOOL: ExternalTool = {
  ...LIST_PLUGINS_SPEC,
  call: async (deps) => ({
    plugins: requireRegistry(
      deps.features.plugins,
    ).listRegisteredPlugins.execute(new ListRegisteredPluginsQuery()),
  }),
};
