// An agent's facts and the rule files, as agent details show them (ADR 0045).
// Reads the spec and the folder: no engine.

import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { AgentRuleReader } from "../../../core/gate/ports/out/agent-rule.reader.ts";
import { isFileError, isNoEntry } from "../definitions/file-errors.ts";
import { agentFacts } from "./facts.ts";
import { ruleNames } from "./rules.ts";

export class PrologAgentRuleReader implements AgentRuleReader {
  constructor(private readonly rulesDir: string | undefined) {}

  facts(spec: AgentSpec): string[] {
    return agentFacts([spec]).map(
      ({ name, args }) => `${name}(${args.map(String).join(", ")})`,
    );
  }

  files(): string[] {
    if (!this.rulesDir) return [];
    try {
      return ruleNames(this.rulesDir);
    } catch (err) {
      if (!isFileError(err)) throw err;
      if (!isNoEntry(err)) process.stderr.write(`rules: ${err.message}\n`);
      return [];
    }
  }
}
