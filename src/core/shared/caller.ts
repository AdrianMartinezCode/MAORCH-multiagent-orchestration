import type { AgentId } from "../agent/domain/model/agent-id.ts";

/** Who asked: an agent, the human, or an outside session `external:<name>`. */
export type Caller = AgentId | "human" | `external:${string}`;

/** What the requester of an eval's tasks starts with: `evals:<run>`, `evals:judge`. */
export const EVAL_CALLER_PREFIX = "evals:";

/** Whether the requester is an eval's: a trial, a judge or a check. */
export const isEvalCaller = (requester: string): boolean =>
  requester.startsWith(EVAL_CALLER_PREFIX);
