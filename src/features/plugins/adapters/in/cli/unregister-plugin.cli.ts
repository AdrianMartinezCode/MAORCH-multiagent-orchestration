import type { CliCommand } from "../../../../adapter-types.ts";
import { UnregisterPluginCommand } from "../../../commands/unregister-plugin/unregister-plugin.command.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";

export function unregisterPluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  id: string,
): void {
  const { cancelled } = requireRegistry(
    ctx.features.plugins,
  ).unregisterPlugin.execute(
    new UnregisterPluginCommand(id, ctx.flags.force === true),
  );
  ctx.out(
    cancelled.length > 0
      ? `removed ${id}; cancelled ${cancelled.length} task(s): ${cancelled.join(", ")}`
      : `removed ${id}`,
  );
}
