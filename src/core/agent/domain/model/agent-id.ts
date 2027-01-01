/** An agent's folder name, or `<plugin>.<folder>` (ADR 0154). */
export type AgentId = string;

/** A team's folder name under `teams/` (ADR 0096). */
export type TeamId = string;

/** A team's lead routes work to its members (ADR 0096). */
export type TeamRole = "lead" | "member";
