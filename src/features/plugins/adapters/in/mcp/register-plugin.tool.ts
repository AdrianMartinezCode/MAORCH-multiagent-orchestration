import type { ExternalTool } from "../../../../types.ts";
import { RegisterPluginCommand } from "../../../commands/register-plugin/register-plugin.command.ts";
import { absolute, requireRegistry } from "./plugin.args.ts";

export const REGISTER_PLUGIN_TOOL: ExternalTool = {
  name: "register_plugin",
  description:
    "Adds a repo's plugin to this server, so its agents appear in list_agents and take tasks without a restart. The repo must be a git repo under the human's home folder with a valid .agentbus/plugin.md. It is added untrusted: its agents' markdown works at once, workspaces are limited to the repo, and any agent.ts code stays off until the human runs `pnpm cli plugins trust <id>` (no tool does that). It needs no confirmation on the page. Use it once validate_plugin shows no errors.",
  inputSchema: {
    type: "object",
    properties: {
      repo: { type: "string", description: "Absolute path of the git repo" },
    },
    required: ["repo"],
  },
  call: async (deps, _caller, args) => {
    const repo = absolute(args, "repo");
    const plugin = requireRegistry(
      deps.features.plugins,
    ).registerPlugin.execute(new RegisterPluginCommand(repo));
    return {
      plugin,
      next: `list_agents shows ${plugin.id}.<name> agents now; give one a task with create_task. Code (agent.ts) stays off until the human runs: pnpm cli plugins trust ${plugin.id}`,
    };
  },
};
