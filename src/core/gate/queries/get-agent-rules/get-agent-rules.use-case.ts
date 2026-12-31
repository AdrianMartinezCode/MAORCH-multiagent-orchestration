import type {
  AgentRules,
  GetAgentRulesPort,
} from "../../ports/in/get-agent-rules.port.ts";
import type { AgentRuleReader } from "../../ports/out/agent-rule.reader.ts";
import type { GetAgentRulesQuery } from "./get-agent-rules.query.ts";

export class GetAgentRulesUseCase implements GetAgentRulesPort {
  constructor(private readonly rules: AgentRuleReader) {}

  execute({ spec }: GetAgentRulesQuery): AgentRules {
    return {
      facts: spec ? this.rules.facts(spec) : [],
      files: this.rules.files(),
    };
  }
}
