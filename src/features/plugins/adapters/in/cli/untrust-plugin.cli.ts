import type { CliCommand } from "../../../../adapter-types.ts";
import { UntrustPluginCommand } from "../../../commands/untrust-plugin/untrust-plugin.command.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";

export function untrustPluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  id: string,
): void {
  requireRegistry(ctx.features.plugins).untrustPlugin.execute(
    new UntrustPluginCommand(id),
  );
  ctx.out(`untrusted ${id}`);
}
