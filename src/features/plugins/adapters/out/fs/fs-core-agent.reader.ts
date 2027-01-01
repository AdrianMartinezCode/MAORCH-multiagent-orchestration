// The core agents: each folder of this server's `agents/` that has an `agent.md` (ADR 0165).
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { CoreAgentReader } from "../../../ports/out/core-agent.reader.ts";

export class FsCoreAgentReader implements CoreAgentReader {
  constructor(private readonly agentsDir: string) {}

  ids(): string[] {
    try {
      return readdirSync(this.agentsDir, { withFileTypes: true })
        .filter(
          (e) =>
            e.isDirectory() &&
            existsSync(join(this.agentsDir, e.name, "agent.md")),
        )
        .map((e) => e.name)
        .sort();
    } catch {
      return [];
    }
  }
}
