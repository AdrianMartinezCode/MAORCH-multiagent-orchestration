// E6 slice 3 removes this: an entry point may not import a ports/out file yet.
import type { ExplainedActionPolicy } from "../../../core/gate/ports/out/explained-action.policy.ts";
import type { RuleReader } from "../../../core/gate/ports/out/rule.reader.ts";

export type GateExplainer = ExplainedActionPolicy & RuleReader;
