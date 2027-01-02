export interface AgentPowerReader {
  /** Whether the agent manages tasks or plugins, or runs evals. */
  hasSpecialPowers(agent: string): boolean;
  /** Whether the agent is offered no tools, so it could end no step. */
  hasNoTools(agent: string): boolean;
}
