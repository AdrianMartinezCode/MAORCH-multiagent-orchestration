import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { CliCommand } from "../../../../adapter-types.ts";
import { ScaffoldFilesExistError } from "../../../domain/errors/scaffold-files-exist.error.ts";
import { ScaffoldPluginQuery } from "../../../queries/scaffold-plugin/scaffold-plugin.query.ts";

/** Writes the starting files into the repo, never over one that is there. */
export function scaffoldPluginCli(
  ctx: Parameters<CliCommand["run"]>[0],
  repo: string,
  id: string,
  agents: string[],
): void {
  const made = ctx.features.plugins.scaffoldPlugin.execute(
    new ScaffoldPluginQuery(resolve(repo), id, agents),
  );
  if (made.existing.length > 0) {
    throw new ScaffoldFilesExistError(made.existing);
  }
  for (const f of made.files) {
    mkdirSync(dirname(f.path), { recursive: true });
    writeFileSync(f.path, f.content);
    ctx.out(`wrote ${f.path}`);
  }
  ctx.out(
    `next: edit the files, then pnpm cli plugins validate ${made.repo} and pnpm cli plugins add ${made.repo}`,
  );
}
