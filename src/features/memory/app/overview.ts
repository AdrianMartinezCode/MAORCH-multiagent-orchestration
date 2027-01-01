// Reads every agent's memory and the human's Claude Code notes, grouped by the
// rules in `domain/model/memory-overview.ts` (ADR 0151). Reads only.
import {
  groupOverview,
  type MemoryOverview,
} from "../domain/model/memory-overview.ts";
import { claudeNotes } from "./claude.ts";
import { memoryDir } from "./names.ts";
import { memoryView } from "./view.ts";

export type { MemoryOverview } from "../domain/model/memory-overview.ts";

/** `repos` are the repo paths the server knows (task and agent workspaces). */
export function memoryOverview(opts: {
  root: string;
  agents: { id: string; dir: string }[];
  repos: string[];
}): MemoryOverview {
  const source = claudeNotes();
  return groupOverview({
    root: opts.root,
    claudeDir: source.projectsDir,
    agents: opts.agents.map((a) => ({
      id: a.id,
      view: memoryView(memoryDir(opts.root, a.id), a.dir),
    })),
    repos: opts.repos,
    notesFor: (repo) => source.notesFor(repo),
  });
}
