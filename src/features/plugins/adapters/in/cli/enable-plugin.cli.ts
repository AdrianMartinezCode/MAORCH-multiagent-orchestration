import type { CliCommand } from "../../../../adapter-types.ts";
import { EnablePluginCommand } from "../../../commands/enable-plugin/enable-plugin.command.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";

export function enablePluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  id: string,
): void {
  requireRegistry(ctx.features.plugins).enablePlugin.execute(
    new EnablePluginCommand(id),
  );
  ctx.out(`enabled ${id}`);
}
