// The special powers of semantics.md, "Shapes written by agents". The keys of
// two of them belong to other features, so they are read off the spec here.
import type { FindAgentPort } from "../../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { AgentPowerReader } from "../../../ports/out/agent-power.reader.ts";

type Powers = {
  readonly managesTasks?: boolean;
  readonly managesPlugins?: boolean;
  readonly runsEvals?: string;
};

export class CoreAgentPowerReader implements AgentPowerReader {
  constructor(private readonly findAgent: FindAgentPort) {}

  hasSpecialPowers(agent: string): boolean {
    const spec: Powers | undefined =
      this.findAgent.execute(new FindAgentQuery(agent)) ?? undefined;
    return Boolean(
      spec?.managesTasks || spec?.managesPlugins || spec?.runsEvals,
    );
  }
}
