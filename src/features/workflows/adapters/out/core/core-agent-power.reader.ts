// The special powers of semantics.md, "Shapes written by agents". The keys of
// two of them belong to other features, so they are read off the spec here.
import type { FindAgentPort } from "../../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { AgentPowerReader } from "../../../ports/out/agent-power.reader.ts";

type Powers = {
  readonly managesTasks?: boolean;
  readonly managesPlugins?: boolean;
  readonly runsEvals?: string;
  /** The mark of the agent that the evals feature offers no tools. */
  readonly judgesEvals?: boolean;
};

export class CoreAgentPowerReader implements AgentPowerReader {
  constructor(private readonly findAgent: FindAgentPort) {}

  hasSpecialPowers(agent: string): boolean {
    const spec = this.powersOf(agent);
    return Boolean(
      spec?.managesTasks || spec?.managesPlugins || spec?.runsEvals,
    );
  }

  hasNoTools(agent: string): boolean {
    return this.powersOf(agent)?.judgesEvals === true;
  }

  private powersOf(agent: string): Powers | undefined {
    return this.findAgent.execute(new FindAgentQuery(agent)) ?? undefined;
  }
}
