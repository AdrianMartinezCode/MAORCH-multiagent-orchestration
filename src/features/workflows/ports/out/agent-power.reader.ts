export interface AgentPowerReader {
  /** Whether the agent manages tasks or plugins, or runs evals. */
  hasSpecialPowers(agent: string): boolean;
}
