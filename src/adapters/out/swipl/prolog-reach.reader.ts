// Who each agent can reach, from rules/core/reach.pl, shown by GET /api/agents
// and the page: reachable/2 follows can_message/2 hops (ADR 0033), and
// hands_task/2 asks the gate which agents it may hand a task to (ADR 0104).
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { ReachReader } from "../../../core/gate/ports/out/reach.reader.ts";
import { agentFacts } from "./facts.ts";
import { reportRulesError } from "./report-rules-error.ts";
import type { PrologRules } from "./rules.ts";

type Opts = { rules: PrologRules; agents: () => AgentSpec[] };

/** Agent id → every other agent `Goal` relates it to, sorted. */
const pairsQuery = (goal: string) =>
  `findall([F, Ts], (agent(F), findall(T, (${goal}, T \\== F), Ts0), sort(Ts0, Ts)), Pairs)`;

export class PrologReachReader implements ReachReader {
  constructor(private readonly opts: Opts) {}

  /** By direct messages: `reachable/2`. */
  messages(): Record<AgentId, AgentId[]> {
    return this.pairs("reachable(F, T)");
  }

  /**
   * By tasks: `hands_task/2`, the agents the gate lets each one hand a task
   * to outside any task (no depth, open-task or budget limits yet), with the
   * agent's own rules applied.
   */
  tasks(): Record<AgentId, AgentId[]> {
    return this.pairs("hands_task(F, T)");
  }

  /** The first agent found settles it, so this is cheaper than `tasks`. */
  handsTasks(agent: AgentId): boolean {
    const { rules, agents } = this.opts;
    try {
      rules.load();
      rules.engine.assertFacts(agentFacts(agents()));
      const goal = "atom_string(F, Id), hands_task(F, _)";
      return rules.engine.once(goal, { Id: agent }) !== null;
    } catch (err) {
      reportRulesError(err);
      return false;
    }
  }

  /**
   * The gate's own clause on a task's folder, asked of a task of the agent for
   * itself: its other rules on a task are about handing one to another.
   */
  mayWorkIn(agent: AgentId, folder: string): boolean {
    const { rules, agents } = this.opts;
    try {
      rules.load();
      rules.engine.assertFacts(agentFacts(agents()));
      const goal =
        "atom_string(A, Id), atom_string(Ws, Folder), " +
        "\\+ feature_rule(tasks, A, create_task(A, Ws), deny, 'workspace_allowed/2')";
      return rules.engine.once(goal, { Id: agent, Folder: folder }) !== null;
    } catch (err) {
      reportRulesError(err);
      return false;
    }
  }

  /** Empty while the rules do not load or the query fails. */
  private pairs(goal: string): Record<AgentId, AgentId[]> {
    const { rules, agents } = this.opts;
    try {
      rules.load();
      rules.engine.assertFacts(agentFacts(agents()));
      const pairs = rules.engine.once(pairsQuery(goal))?.Pairs as [
        AgentId,
        AgentId[],
      ][];
      return Object.fromEntries(pairs ?? []);
    } catch (err) {
      reportRulesError(err);
      return {};
    }
  }
}
