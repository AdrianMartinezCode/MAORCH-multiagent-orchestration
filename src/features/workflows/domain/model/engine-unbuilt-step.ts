// The kinds of node the engine cannot carry out yet: `$owner` and `human` (4e),
// `workflow` and `for_each` (4f). Each gets a file of its own beside the agent's;
// until then such a node is held for the owner.

import type { AttemptKey } from "./attempt.ts";
import { type EngineDraft, fresh } from "./engine-plan.ts";
import { type GraphNode, OWNER } from "./graph.ts";

function kindOf(node: GraphNode): string {
  if (node.kind !== "agent") return `a \`${node.kind}\` step`;
  return node.agent === OWNER
    ? "a step that you do yourself"
    : "a step with `for_each`";
}

export function beginUnbuilt(
  draft: EngineDraft,
  node: GraphNode,
  key: AttemptKey,
): void {
  draft.hold(fresh(key), { kind: "not-built", what: kindOf(node) });
}
