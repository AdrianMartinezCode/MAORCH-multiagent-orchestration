// `plugins trust <id>`: the only way to pin a plugin's code (ADR 0154).
import type { CliCommand } from "../../../../adapter-types.ts";
import { TrustPluginCommand } from "../../../commands/trust-plugin/trust-plugin.command.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";

export function trustPluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  id: string,
): void {
  const { files, hash } = requireRegistry(
    ctx.features.plugins,
  ).trustPlugin.execute(new TrustPluginCommand(id));
  ctx.out(
    files.length > 0
      ? `trusted ${id}: pinned ${files.length} file(s)`
      : `trusted ${id}: no agent.ts, events.json or code to pin`,
  );
  for (const f of files) ctx.out(`  ${f}`);
  ctx.out(`hash: ${hash}`);
}
