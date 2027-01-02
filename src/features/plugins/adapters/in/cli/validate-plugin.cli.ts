import type { CliCommand } from "../../../../adapter-types.ts";
import { ValidatePluginQuery } from "../../../queries/validate-plugin/validate-plugin.query.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";
import { pluginIssueLine } from "./plugin-issue-line.response.ts";

/** Returns the exit code: 1 when loading would report an error. */
export function validatePluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  target: string,
): number {
  const v = requireRegistry(ctx.features.plugins).validatePlugin.execute(
    new ValidatePluginQuery(target),
  );
  if (ctx.json) ctx.out(JSON.stringify(v, null, 2));
  else {
    ctx.out(`${v.id ?? "no valid manifest"}  (${v.path})  trust: ${v.trust}`);
    ctx.out(`  agents: ${v.agents.join(", ") || "none"}`);
    for (const s of v.shapes ?? []) {
      const line = s.shape === null ? "no shape" : `shape ${s.shape}`;
      ctx.out(`  workflow ${s.name}: ${line}`);
    }
    for (const e of v.errors) ctx.out(`  error: ${pluginIssueLine(e)}`);
    for (const w of v.warnings) ctx.out(`  warning: ${pluginIssueLine(w)}`);
    if (v.errors.length === 0) ctx.out("  ok");
  }
  return v.errors.length > 0 ? 1 : 0;
}
