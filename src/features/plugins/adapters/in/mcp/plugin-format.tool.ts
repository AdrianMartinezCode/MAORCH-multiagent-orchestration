import type { ExternalTool } from "../../../../types.ts";
import { GetPluginFormatQuery } from "../../../queries/get-plugin-format/get-plugin-format.query.ts";
import { PLUGIN_FORMAT_SPEC } from "./plugin.args.ts";

export const PLUGIN_FORMAT_TOOL: ExternalTool = {
  ...PLUGIN_FORMAT_SPEC,
  call: async (deps) =>
    deps.features.plugins.getPluginFormat.execute(new GetPluginFormatQuery()),
};
