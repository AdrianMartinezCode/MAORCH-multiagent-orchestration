// Temp definition folders for the repository contract tests.
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { PluginRoot } from "../../../src/core/plugin/domain/model/plugin-root.ts";

export function tempDir(prefix: string): string {
  return realpathSync(mkdtempSync(join(tmpdir(), `${prefix}-`)));
}

export function write(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export function writeAgent(
  agentsDir: string,
  name: string,
  description = `The ${name}.`,
): void {
  write(
    join(agentsDir, name, "agent.md"),
    `---\nname: ${name}\ndescription: ${description}\nrunner: claude-sdk\nmodel: sonnet\nworkspace: .\n---\nYou work.\n`,
  );
}

export function writeTeam(
  teamsDir: string,
  name: string,
  lead: string,
  members: string[],
  description = `The ${name}.`,
): void {
  write(
    join(teamsDir, name, "team.md"),
    `---\nname: ${name}\ndescription: ${description}\nlead: ${lead}\nmembers: [${members.join(", ")}]\n---\nWork together.\n`,
  );
}

export function writePluginManifest(
  definitionsDir: string,
  id: string,
  name = id,
): void {
  write(
    join(definitionsDir, "plugin.md"),
    `---\nid: ${id}\nname: ${name}\nversion: 0.1.0\nworkspaces: [.]\n---\nA plugin.\n`,
  );
}

/** A plugin repo with `.agentbus/plugin.md`, served by the server at `serverRoot`. */
export function pluginRepo(id: string, serverRoot: string): PluginRoot {
  const repoDir = tempDir(`repo-${id}`);
  const definitionsDir = join(repoDir, ".agentbus");
  writePluginManifest(definitionsDir, id);
  return { definitionsDir, repoDir, serverRoot };
}
