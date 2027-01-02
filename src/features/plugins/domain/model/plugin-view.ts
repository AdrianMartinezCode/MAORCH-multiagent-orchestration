// One plugin as `plugins list` shows it, from its entry and what the reader found.
import {
  type Inspection,
  type PluginIssue,
  type RuleName,
  shownIssue,
} from "./inspection.ts";
import { manifestPathOf, type PluginEntry, type Trust } from "./plugin.ts";
import type { PluginWorkflow } from "./plugin-workflow.ts";

export type PluginView = PluginEntry & {
  name: string | null;
  version: string | null;
  trust: Trust;
  /** Why it loads nothing, naming its path; null when intact. */
  broken: string | null;
  /** The ids of the agents that load. */
  agents: string[];
  /** What it brings besides agents, by full id: `audio.dev`, `audio.change`, `shared:audio.eq`. */
  teams: string[];
  workflows: string[];
  skills: string[];
  /** The rules plugin.md assigns to every one of its agents. */
  rules: RuleName[];
  /** The id its manifest declares, when that is not the one it was registered under. */
  manifestId: string | null;
  errors: PluginIssue[];
  /**
   * The ids of its code agents that do not run because the code is not trusted
   * (trust `none` or `stale`). Trust alone cannot say: a plugin of markdown
   * agents needs none. Their load errors stay in `errors`.
   */
  codeOff: string[];
  /** Its `workflows/` as shapes; left out when it has none. */
  shapes?: readonly PluginWorkflow[];
};

/** The agent of a trust error: its file is `agents/<folder>/agent.md` or `agent.ts`. */
export const codeOffIds = (plugin: string, errors: PluginIssue[]): string[] =>
  errors
    .filter((e) => e.code === "code_off")
    .map((e) => `${plugin}.${e.file.split(/[/\\]/).at(-2)}`);

/** The manifest's id when it is not the registered one, else null. */
const mismatchedId = (entry: PluginEntry, found: Inspection): string | null =>
  found.manifest && found.manifest.id !== entry.id ? found.manifest.id : null;

/** A broken entry loads nothing and is not inspected. */
export const brokenPluginView = (
  entry: PluginEntry,
  broken: string,
): PluginView => ({
  ...entry,
  name: null,
  version: null,
  trust: entry.trustedHash ? "stale" : "none",
  broken,
  agents: [],
  teams: [],
  workflows: [],
  skills: [],
  rules: [],
  manifestId: null,
  errors: [],
  codeOff: [],
});

export function pluginView(
  entry: PluginEntry,
  found: Inspection,
  trust: Trust,
  /** What its `workflows/` holds. */
  shapes: readonly PluginWorkflow[],
): PluginView {
  const manifestId = mismatchedId(entry, found);
  const errors = [...found.errors];
  if (manifestId !== null) {
    errors.push({
      file: manifestPathOf(entry.path),
      field: "id",
      problem: `is '${manifestId}' but the plugin was registered as '${entry.id}': remove and add it again`,
    });
  }
  return {
    ...entry,
    name: found.manifest?.name ?? null,
    version: found.manifest?.version ?? null,
    trust,
    broken: null,
    agents: found.agents,
    teams: found.teams,
    workflows: shapes.map((w) => `${entry.id}.${w.name}`),
    skills: found.skills,
    rules: found.rules,
    manifestId,
    errors: errors.map(shownIssue),
    codeOff: codeOffIds(entry.id, errors),
    ...(shapes.length > 0 && { shapes }),
  };
}
