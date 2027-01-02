import { qualified } from "../../../plugin/domain/model/plugin-id.ts";

/** An agent's folder name, or `<plugin>.<folder>` (ADR 0154). */
export type AgentId = string;

/**
 * What names one agent folder, as a regex source: letters, digits, `_` and `-`.
 * Loading a folder checks no name, so everything that names an agent asks this.
 */
export const AGENT_NAME = "[\\w-]+";
/** An agent as written: its name, or `<plugin>.<name>`. */
export const AGENT_ID = qualified(AGENT_NAME);

/** A team's folder name under `teams/` (ADR 0096). */
export type TeamId = string;

/** A team's lead routes work to its members (ADR 0096). */
export type TeamRole = "lead" | "member";
