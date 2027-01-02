import type { CliCommand } from "../../../../adapter-types.ts";
import { ListRegisteredPluginsQuery } from "../../../queries/list-registered-plugins/list-registered-plugins.query.ts";
import { requireRegistry } from "../mcp/plugin.args.ts";
import { pluginIssueLine } from "./plugin-issue-line.response.ts";
export function listRegisteredPluginsCli(
  ctx: Parameters<CliCommand["run"]>[0],
): void {
  const plugins = requireRegistry(
    ctx.features.plugins,
  ).listRegisteredPlugins.execute(new ListRegisteredPluginsQuery());
  if (ctx.json) {
    ctx.out(JSON.stringify({ plugins }));
    return;
  }
  if (plugins.length === 0) ctx.out("plugins: none");
  for (const p of plugins) {
    ctx.out(
      `${p.id}  ${p.enabled ? "enabled" : "disabled"}  trust: ${p.trust}  (${p.path})`,
    );
    if (p.broken) ctx.out(`  broken: ${p.broken}`);
    else ctx.out(`  agents: ${p.agents.join(", ") || "none"}`);
    for (const w of p.shapes ?? []) {
      const why = w.problems.map((x) => `${x.at}: ${x.problem}`).join(" ");
      const line = w.shape === null ? `no shape: ${why}` : `shape ${w.shape}`;
      ctx.out(`  workflow ${w.name}: ${line}`);
    }
    for (const e of p.errors) ctx.out(`  error: ${pluginIssueLine(e)}`);
  }
}
