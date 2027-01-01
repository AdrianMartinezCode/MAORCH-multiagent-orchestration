export class GetAgentMemoryQuery {
  constructor(
    readonly memoryRoot: string,
    readonly agent: string,
    /** The agent's folder, which holds the old MEMORY.md. */
    readonly agentDir: string,
  ) {}
}
