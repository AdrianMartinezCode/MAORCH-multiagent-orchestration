// The plugin tools an outside Claude session has on /mcp/external and through
// the stdio bridge (ADR 0154, decision 12; epic E3), each with a twin under
// `pnpm cli plugins`. Registering needs no confirmation on the page (decision 5).
// There is no tool for trust or untrust: pinning code stays a human act at the
// terminal, and `test/plugins-api.test.ts` checks that nothing here reaches it.
// The agents' own tools (ADR 0160) are in `../turn/plugin.tools.ts`.
import type { ExternalPart } from "../../../../types.ts";
import { LIST_PLUGINS_TOOL } from "./list-plugins.tool.ts";
import { PLUGIN_FORMAT_TOOL } from "./plugin-format.tool.ts";
import { REGISTER_PLUGIN_TOOL } from "./register-plugin.tool.ts";
import { SCAFFOLD_PLUGIN_TOOL } from "./scaffold-plugin.tool.ts";
import { UNREGISTER_PLUGIN_TOOL } from "./unregister-plugin.tool.ts";
import { VALIDATE_PLUGIN_TOOL } from "./validate-plugin.tool.ts";

export const PLUGINS_EXTERNAL: ExternalPart = {
  tools: [
    PLUGIN_FORMAT_TOOL,
    SCAFFOLD_PLUGIN_TOOL,
    VALIDATE_PLUGIN_TOOL,
    REGISTER_PLUGIN_TOOL,
    UNREGISTER_PLUGIN_TOOL,
    LIST_PLUGINS_TOOL,
  ],
};
