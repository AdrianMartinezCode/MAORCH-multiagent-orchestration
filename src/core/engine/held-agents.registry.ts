import type { AgentId } from "../agent/domain/model/agent-id.ts";
import type { MessageQueue } from "../message/ports/out/message.queue.ts";

/** Later than any message: `activeBefore` it is everything queued or claimed. */
const EVER = "9999-12-31T23:59:59.999Z";

/** The agents held because their rules do not load; their messages stay queued. */
export class HeldAgentsRegistry {
  /**
   * Agents whose last gate answer was that the rules do not load. One leaves on
   * its next good answer. `holding` also drops one that no longer exists, or has
   * no message queued or claimed: no gate answer would come for it.
   */
  private readonly rulesBroken = new Set<AgentId>();
  /**
   * The agents of `rulesBroken` that the claim leaves out: asked again by the
   * next pass, and every `pollMs` while a turn runs.
   */
  private readonly skipped = new Set<AgentId>();

  constructor(
    private readonly queue: Pick<MessageQueue, "activeBefore">,
    /** Undefined for an agent that no longer exists. */
    private readonly agents: (id: AgentId) => object | undefined,
  ) {}

  /** The gate answered that the rules do not load. */
  rulesFailed(id: AgentId): void {
    this.rulesBroken.add(id);
    this.skipped.add(id);
  }

  /** The gate gave a good answer. */
  rulesLoaded(id: AgentId): void {
    this.rulesBroken.delete(id);
  }

  /** The next claim may take their messages again. */
  askAgain(): void {
    this.skipped.clear();
  }

  /** The agents the claim leaves out. */
  except(): AgentId[] {
    return [...this.skipped];
  }

  /** Whether the claim leaves some agent out now. */
  skipping(): boolean {
    return this.skipped.size > 0;
  }

  /** Whether some held agent still has a message waiting. */
  holding(): boolean {
    if (this.rulesBroken.size === 0) return false;
    const waiting = new Set(this.queue.activeBefore(EVER).map((m) => m.to));
    for (const id of this.rulesBroken) {
      if (!waiting.has(id) || !this.agents(id)) {
        this.rulesBroken.delete(id);
      }
    }
    return this.rulesBroken.size > 0;
  }
}
