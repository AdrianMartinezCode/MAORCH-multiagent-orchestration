// `memory [<agent>]`: one count line per agent, or one agent's topics in every
// scope (ADR 0125).
import { AgentNotFoundError } from "../../../../../core/agent/domain/errors/agent-not-found.error.ts";
import { ListAgentListingsQuery } from "../../../../../core/agent/queries/list-agent-listings/list-agent-listings.query.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import type { MemoryTopicView } from "../../../domain/model/agent-memory.ts";
import { GetAgentMemoryQuery } from "../../../queries/get-agent-memory/get-agent-memory.query.ts";

const notesIn = (topics: MemoryTopicView[]) =>
  topics.reduce((n, t) => n + t.notes.length, 0);

export function getAgentMemoryCli(
  ctx: Parameters<CliCommand["run"]>[0],
  memoryRoot: string,
  agent: string | undefined,
): void {
  // The agents of the agents folder: this command leaves out plugin agents.
  const agents = ctx.agents.listListings
    .execute(new ListAgentListingsQuery())
    .filter((a) => a.pluginId === undefined);
  const viewOf = (id: string, dir: string) =>
    ctx.features.memory.getAgentMemory.execute(
      new GetAgentMemoryQuery(memoryRoot, id, dir),
    );
  if (agent === undefined) {
    for (const a of agents) {
      const v = viewOf(a.id, a.dir);
      const topics = v.projects.flatMap((p) => p.topics);
      ctx.out(
        `${a.id}: role ${v.role.length} topics (${notesIn(v.role)} notes), ${v.projects.length} projects, ${topics.length} topics (${notesIn(topics)} notes)`,
      );
    }
    return;
  }
  const found = agents.find((a) => a.id === agent);
  if (!found) throw new AgentNotFoundError(`no agent '${agent}'`);
  const v = viewOf(found.id, found.dir);
  if (ctx.json) {
    ctx.out(JSON.stringify(v, null, 2));
    return;
  }
  ctx.out(`memory of ${found.id} in ${v.dir}`);
  const groups = [
    { title: "role", topics: v.role },
    ...v.projects.map((p) => ({
      title: `project ${p.key} (${p.path ?? "path unknown"})`,
      topics: p.topics,
    })),
  ];
  for (const g of groups) {
    ctx.out(`\n${g.title}`);
    if (g.topics.length === 0) ctx.out("  no topics");
    for (const t of g.topics) {
      const marks = [
        t.always && "always",
        t.readOnly && "read-only",
        `${t.notes.length} notes`,
        t.modified?.slice(0, 10),
      ].filter(Boolean);
      ctx.out(`  ${t.name} (${marks.join(", ")}): ${t.description}`);
      for (const n of t.notes) ctx.out(`    - ${n}`);
    }
  }
}
