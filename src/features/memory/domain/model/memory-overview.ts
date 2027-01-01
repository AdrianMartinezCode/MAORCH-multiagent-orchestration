// Every agent's notes grouped by project, with the human's Claude Code notes
// next to them (ADR 0151).
import { resolve } from "node:path";
import type { MemoryTopicView, MemoryView } from "./agent-memory.ts";
import type { ClaudeNotes } from "./personal-notes.ts";
import { sanitizeKey } from "./topic-name.ts";

export type MemoryOverview = {
  /** The agents' memory root. */
  root: string;
  /** The folder holding the Claude notes of every repo. */
  claudeDir: string;
  /** Agents with role topics. */
  roles: { agent: string; topics: MemoryTopicView[] }[];
  /** `path` is null for a folder without a `.path` file. */
  projects: {
    path: string | null;
    key: string;
    agents: { agent: string; key: string; topics: MemoryTopicView[] }[];
    /** Null when Claude Code keeps no notes for the repo. */
    claude: ClaudeNotes | null;
  }[];
};

type Group = MemoryOverview["projects"][number];

const hasNotes = (c: ClaudeNotes | null) =>
  c !== null && (c.notes.length > 0 || c.index.length > 0);

type AgentView = { id: string; view: MemoryView };

/** The repo paths a group can have, whose Claude notes the overview shows. */
export const overviewRepos = (
  agents: AgentView[],
  repos: string[],
): string[] => [
  ...new Set(
    [
      ...agents.flatMap((a) => a.view.projects.flatMap((p) => p.path || [])),
      ...repos,
    ].map((path) => resolve(path)),
  ),
];

/**
 * `repos` are the repo paths the server knows besides the agents' project
 * folders (task and agent workspaces); `claude` holds the Claude notes of each
 * of `overviewRepos`. A project with no agent topics and no Claude notes is
 * left out.
 */
export function groupOverview(read: {
  root: string;
  claudeDir: string;
  agents: AgentView[];
  repos: string[];
  claude: ReadonlyMap<string, ClaudeNotes>;
}): MemoryOverview {
  const groups = new Map<string, Group>();
  const group = (path: string | null, key: string): Group => {
    const id = path ?? `\0${key}`;
    let g = groups.get(id);
    if (!g) {
      g = {
        path,
        key: path ? sanitizeKey(path) : key,
        agents: [],
        claude: null,
      };
      groups.set(id, g);
    }
    return g;
  };
  const roles: MemoryOverview["roles"] = [];
  for (const { id: agent, view } of read.agents) {
    if (view.role.length > 0) roles.push({ agent, topics: view.role });
    for (const p of view.projects) {
      group(p.path ? resolve(p.path) : null, p.key).agents.push({
        agent,
        key: p.key,
        topics: p.topics,
      });
    }
  }
  for (const repo of read.repos) group(resolve(repo), "");
  for (const g of groups.values()) {
    if (g.path === null) continue;
    const notes = read.claude.get(g.path);
    g.claude = notes?.exists ? notes : null;
  }
  const projects = [...groups.values()]
    .filter((g) => g.agents.length > 0 || hasNotes(g.claude))
    .sort(
      (a, b) =>
        Number(a.path === null) - Number(b.path === null) ||
        (a.path ?? a.key).localeCompare(b.path ?? b.key),
    );
  return { root: read.root, claudeDir: read.claudeDir, roles, projects };
}
