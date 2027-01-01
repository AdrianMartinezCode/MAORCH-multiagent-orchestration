// `memory --projects`: every agent's notes by project, with the human's Claude
// notes beside them (ADR 0151). Read only.
import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import type { MemoryTopicView } from "../../../domain/model/agent-memory.ts";
import { GetMemoryOverviewQuery } from "../../../queries/get-memory-overview/get-memory-overview.query.ts";
import { personalNoteLines } from "./personal-note-lines.response.ts";

const topicLines = (topics: MemoryTopicView[], indent: string): string[] =>
  topics.flatMap((t) => [
    `${indent}${t.name} (${t.notes.length} notes${t.modified ? `, ${t.modified.slice(0, 10)}` : ""}): ${t.description}`,
    ...t.notes.map((n) => `${indent}  - ${n}`),
  ]);

export function getMemoryOverviewCli(
  ctx: Parameters<CliCommand["run"]>[0],
  memoryRoot: string | undefined,
): void {
  const view = ctx.features.memory.getMemoryOverview.execute(
    new GetMemoryOverviewQuery(memoryRoot ?? defaultMemoryRoot()),
  );
  if (ctx.json) {
    ctx.out(JSON.stringify(view, null, 2));
    return;
  }
  ctx.out(`memory in ${view.root}; Claude notes in ${view.claudeDir}`);
  for (const r of view.roles) {
    ctx.out(`\nrole notes of ${r.agent}`);
    for (const l of topicLines(r.topics, "  ")) ctx.out(l);
  }
  for (const p of view.projects) {
    ctx.out(`\nproject ${p.path ?? `${p.key} (path unknown)`}`);
    for (const a of p.agents) {
      ctx.out(`  ${a.agent}:`);
      for (const l of topicLines(a.topics, "    ")) ctx.out(l);
    }
    if (p.claude) {
      ctx.out("  Claude notes:");
      for (const l of personalNoteLines(p.claude, "    ")) ctx.out(l);
    }
  }
}
