import type { CliCommand } from "../../../../adapter-types.ts";
import { DisablePluginCommand } from "../../../commands/disable-plugin/disable-plugin.command.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";

export function disablePluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  id: string,
): void {
  requireRegistry(ctx.features.plugins).disablePlugin.execute(
    new DisablePluginCommand(id),
  );
  ctx.out(`disabled ${id}`);
}
