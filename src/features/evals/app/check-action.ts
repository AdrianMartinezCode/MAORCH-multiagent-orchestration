// The gate's view of a case's `run:` command (ADR 0162 §4): the action
// `eval_check(Target, Cmd)`, made by the suite runner as the caller `evals:<run>`.
// It is registered as a feature action so the gate can name it, and offered to
// no agent: an agent that names it is denied by `eval_check/2` (rules/features/evals.pl).
import type { FeatureAction, FeatureTool } from "../../types.ts";
import { type EvalCheck, evalCheck } from "../domain/model/eval-check.ts";

export type { EvalCheck } from "../domain/model/eval-check.ts";

/** The action for `command`, as the chain takes a feature's action. */
export function evalCheckAction(target: string, command: string) {
  return evalCheck(target, command) as unknown as FeatureAction;
}

const asCheck = (a: FeatureAction) => a as unknown as EvalCheck;

export const EVAL_CHECK: FeatureTool = {
  name: "eval_check",
  kind: "eval_check",
  description: "Run a case's command in a trial workspace (suite runner only).",
  inputSchema: { type: "object", properties: {} },
  offered: () => false,
  toAction: () => ({ error: "eval_check is not a tool agents may call" }),
  term: (action) => [
    "eval_check",
    asCheck(action).target,
    asCheck(action).command,
  ],
  execute: () => "",
};

export const EVALS_TOOLS: FeatureTool[] = [EVAL_CHECK];
