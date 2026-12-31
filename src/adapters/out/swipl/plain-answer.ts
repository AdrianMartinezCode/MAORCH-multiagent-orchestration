// The plain answer of decide_steps/5, as the live gate and the explainer read it.

import type { GateResult } from "../../../core/gate/domain/model/gate-result.ts";
import type { PrologRules } from "./rules.ts";
import type { PlainSteps } from "./trace-steps.ts";

export type Answer = { decision: GateResult["decision"]; rule: string };

const DECISIONS = new Set<string>(["allow", "deny", "ask"]);

export function plainOf(
  found: ReturnType<PrologRules["engine"]["once"]>,
): PlainSteps {
  const decision = found?.D;
  const rule = found?.R;
  if (typeof decision !== "string" || !DECISIONS.has(decision)) {
    throw new Error(`decide/4 gave no decision: ${JSON.stringify(found)}`);
  }
  if (typeof rule !== "string") {
    throw new Error(`decide/4 gave no rule: ${JSON.stringify(found)}`);
  }
  const final: Answer = { decision: decision as Answer["decision"], rule };
  const s = found?.Steps;
  if (!Array.isArray(s) || s.length !== 6) {
    return { after: [final, final, final], final };
  }
  const at = (i: number): Answer => ({
    decision: s[i] as Answer["decision"],
    rule: s[i + 1] as string,
  });
  return { after: [at(0), at(2), at(4)], final };
}
