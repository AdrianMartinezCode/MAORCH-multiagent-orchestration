import type { ExternalTool } from "../../../../types.ts";
import { UnregisterPluginCommand } from "../../../commands/unregister-plugin/unregister-plugin.command.ts";
import { bad, requireRegistry, text } from "./plugin.args.ts";

export const UNREGISTER_PLUGIN_TOOL: ExternalTool = {
  name: "unregister_plugin",
  description:
    "Removes a plugin from this server, so its agents disappear from list_agents. The repo and the agents' memory notes stay. If its agents have open tasks it refuses and names them; force cancels those tasks and their subtasks. Use it to remove a repo's agents.",
  inputSchema: {
    type: "object",
    properties: {
      id: { type: "string", description: "The plugin id, from list_plugins" },
      force: {
        type: "boolean",
        description: "Cancel the plugin's open tasks too (default false)",
      },
    },
    required: ["id"],
  },
  call: async (deps, _caller, args) => {
    const { force } = args;
    if (force !== undefined && typeof force !== "boolean") {
      bad("force must be true or false");
    }
    return requireRegistry(deps.features.plugins).unregisterPlugin.execute(
      new UnregisterPluginCommand(text(args, "id"), force === true),
    );
  },
};
