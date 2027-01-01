import type { CliCommand } from "../../../../adapter-types.ts";
import { RegisterPluginCommand } from "../../../commands/register-plugin/register-plugin.command.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";

export function registerPluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  repo: string,
): void {
  const w = ctx.flags.workspace;
  const entry = requireRegistry(ctx.features.plugins).registerPlugin.execute(
    new RegisterPluginCommand(repo, Array.isArray(w) ? w : undefined),
  );
  ctx.out(
    `added ${entry.id} (${entry.path}), untrusted: its agent.ts code stays off until pnpm cli plugins trust ${entry.id}`,
  );
}
