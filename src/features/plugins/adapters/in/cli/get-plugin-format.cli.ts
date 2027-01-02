import type { CliCommand } from "../../../../adapter-types.ts";
import type { PluginFormat } from "../../../domain/model/format.ts";
import { GetPluginFormatQuery } from "../../../queries/get-plugin-format/get-plugin-format.query.ts";

export function getPluginFormatCli(
  ctx: Parameters<CliCommand["run"]>[0],
): void {
  const f = ctx.features.plugins.getPluginFormat.execute(
    new GetPluginFormatQuery(),
  );
  if (ctx.json) ctx.out(JSON.stringify(f));
  else for (const line of formatLines(f)) ctx.out(line);
}

/** `plugins format` as text: the sections of `plugin_format`, one per heading. */
function formatLines(f: PluginFormat): string[] {
  return [
    "Layout (in the repo):",
    ...f.layout.map((l) => `  ${l.path}\n    ${l.what}`),
    "",
    "Manifest (.agentbus/plugin.md frontmatter):",
    ...f.manifest.map(
      (m) =>
        `  ${m.field}${m.required ? " (required)" : ""}: ${m.type}\n    ${m.meaning}`,
    ),
    "",
    "A plugin or an agent fails to load when:",
    ...f.loadErrors.map((e) => `  - ${e}`),
    "",
    "Frontmatter limits for a plugin's agents:",
    ...f.frontmatterLimits.map((e) => `  - ${e}`),
    "",
    "Rules a rules: entry may name:",
    ...Object.entries(f.rules).map(([name, r]) => {
      const rule = r as {
        params: { name: string; type: string }[];
        strengths: string[];
        means: string;
      };
      const params = rule.params.map((p) => `${p.name}: ${p.type}`).join(", ");
      return `  ${name}(${params})  [${rule.strengths.join(", ")}]\n    ${rule.means}`;
    }),
  ];
}
