import type { Interceptor } from "./interceptor.ts";
import { askGate } from "./steps/ask-gate.ts";
import { auditDecision } from "./steps/audit-decision.ts";
import { checkGuards } from "./steps/check-guards.ts";
import { executeCall } from "./steps/execute-call.ts";
import { resolveCall } from "./steps/resolve-call.ts";
import { settleApproval } from "./steps/settle-approval.ts";

/** The core steps; `limits`, `budget` and `metrics` are empty slots for now. */
export const CORE_STEPS: Interceptor[] = [
  resolveCall,
  checkGuards,
  askGate,
  settleApproval,
  auditDecision,
  executeCall,
];
