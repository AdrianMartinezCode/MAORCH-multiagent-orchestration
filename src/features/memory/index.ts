// Scoped agent memory (ADR 0125) as a feature module (ADR 0128, 0132).
import { defineFeature } from "../adapter-types.ts";
import { MEMORY_CLI } from "./adapters/in/cli/cli.ts";
import { memoryRoutes } from "./adapters/in/http/route.ts";
import { MEMORY_EXTERNAL } from "./adapters/in/mcp/mcp.ts";
import { MEMORY_MIGRATION } from "./adapters/out/sqlite/migration.ts";
import { SqliteNoteChangeRepository } from "./adapters/out/sqlite/sqlite-note-change.repository.ts";
import { CLAUDE_MEMORY, claudeMemoryFacts } from "./app/claude-field.ts";
import { memoryContext } from "./app/context.ts";
import { memoryDir } from "./app/names.ts";
import { MEMORY_TOOLS } from "./app/tools.ts";
import { memoryView } from "./app/view.ts";

export const memory = defineFeature({
  id: "memory",
  context: memoryContext,
  memorySection: true,
  tools: MEMORY_TOOLS,
  frontmatter: [CLAUDE_MEMORY],
  facts: claudeMemoryFacts,
  factNames: ["claude_memory"],
  routes: memoryRoutes,
  cli: [MEMORY_CLI],
  // Outside sessions list and read notes and propose changes (ADR 0169).
  external: MEMORY_EXTERNAL,
  migrations: [MEMORY_MIGRATION],
  stores: (db) => ({ memoryChanges: new SqliteNoteChangeRepository(db) }),
  // Role and every project's topics (ADR 0125).
  agentView: (agent) => ({
    memory: memoryView(memoryDir(agent.memoryRoot, agent.id), agent.dir),
  }),
});
