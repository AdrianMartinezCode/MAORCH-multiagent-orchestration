import type { LoadedAgent } from "../../../src/core/agent/domain/model/agent-code.ts";
import type { AgentId } from "../../../src/core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { AgentRepository } from "../../../src/core/agent/ports/out/agent.repository.ts";
import type { AgentFolderReader } from "../../../src/core/agent/ports/out/agent-folder.reader.ts";
import { within } from "../../../src/core/plugin/domain/model/plugin-code.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";

/** An agent folder; `spec` is null when its `agent.md` is broken. */
export type HeldAgent = {
  id: AgentId;
  spec: AgentSpec | null;
  pluginId?: string;
};

class InMemoryAgentFolder implements AgentFolderReader {
  readonly id: AgentId;
  readonly dir: string;
  readonly memoryRoot = "/memory";
  readonly pluginId: string | undefined;

  constructor(private readonly held: HeldAgent) {
    this.id = held.id;
    this.dir = `/agents/${held.id}`;
    this.pluginId = held.pluginId;
  }

  load(): AgentSpec {
    if (!this.held.spec) {
      throw new AgentConfigError(`${this.dir}/agent.md`, null, "broken");
    }
    return this.held.spec;
  }

  async loadWithCode(): Promise<LoadedAgent> {
    const tools = new Map();
    return { spec: this.load(), tools, code: { tools } };
  }
}

/** Holds the folders a test gives it, core's first, each group sorted by name. */
export class InMemoryAgentRepository implements AgentRepository {
  constructor(private readonly held: HeldAgent[]) {}

  put(agent: HeldAgent): void {
    const at = this.held.findIndex((a) => a.id === agent.id);
    if (at < 0) this.held.push(agent);
    else this.held[at] = agent;
  }

  has(id: AgentId): boolean {
    return this.held.some((a) => a.id === id);
  }

  find(id: AgentId): AgentSpec | null {
    return this.held.find((a) => a.id === id)?.spec ?? null;
  }

  all(workspace?: string): AgentSpec[] {
    return this.held
      .flatMap((a) => (a.spec ? [a.spec] : []))
      .filter(
        (s) =>
          workspace === undefined || !s.repoDir || within(s.repoDir, workspace),
      );
  }

  folders(): AgentFolderReader[] {
    return this.held.map((a) => new InMemoryAgentFolder(a));
  }
}
