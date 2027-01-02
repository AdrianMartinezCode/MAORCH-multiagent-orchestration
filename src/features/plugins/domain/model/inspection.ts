// What a plugin's folder on disk loads as.

/** A load error as `plugins list` and `plugins validate` show it: file, field, problem. */
export type PluginIssue = {
  file: string;
  field: string | null;
  problem: string;
  /** Which kind it is: `overlaps_core` a warning, `code_off` code that is not trusted. */
  code?: "overlaps_core" | "code_off";
};

/** An error as `plugins list` and `validate` give it: without its code. */
export const shownIssue = ({
  code: _code,
  ...issue
}: PluginIssue): PluginIssue => issue;

/** What the plugin's manifest says, as the registry needs it. */
export type ManifestInfo = { id: string; name: string; version: string };

/** A `rules:` entry of plugin.md as the page shows it. */
export type RuleName = { rule: string; strength: string };

/** What a plugin's folder loads as: what it brings, and every load error. */
export type Inspection = {
  manifest: ManifestInfo | null;
  agents: string[];
  /** The full ids of its teams, workflows and shared skills (`audio.dev`, `audio.change`, `shared:audio.eq`). */
  teams: string[];
  workflows: string[];
  skills: string[];
  /** The rules plugin.md assigns to every agent of the plugin. */
  rules: RuleName[];
  errors: PluginIssue[];
};
