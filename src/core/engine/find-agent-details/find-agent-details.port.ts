import type { AgentListing } from "../../agent/domain/model/agent-listing.ts";
import type { Approval } from "../../approval/domain/model/approval.ts";
import type { AgentRules } from "../../gate/ports/in/get-agent-rules.port.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { AgentActivity } from "../../turn/domain/model/agent-activity.ts";
import type { LiveTurn } from "../../turn/domain/model/live-turn.ts";
import type { WorktreeInstance } from "../../worktree/domain/model/worktree-instance.ts";
import type { FindAgentDetailsQuery } from "./find-agent-details.query.ts";

/** Everything about one agent (ADR 0045), also when its `agent.md` is broken. */
export type FoundAgentDetails = {
  agent: AgentListing;
  /** Each feature's view of the agent, such as `memory` (ADR 0132). */
  views: Record<string, unknown>;
  rules: AgentRules;
  /** Whom it can message. */
  reaches: string[];
  approvals: Approval[];
  /** Its running turns with their latest metrics (ADR 0053). */
  live: LiveTurn[];
  /** Its instance worktrees with the most to show, at most 20. */
  instances: WorktreeInstance[];
  instancesTotal: number;
  /** Workflows it reads: its own and its team's, by name (ADR 0115). */
  workflows: string[];
  activity: AgentActivity;
};

/** Throws AgentNotFoundError for an id no folder has. */
export interface FindAgentDetailsPort
  extends UseCase<FindAgentDetailsQuery, Promise<FoundAgentDetails>> {}
