// The kind of node the engine cannot carry out yet: `workflow`, the nested run
// (4f). Such a node is held for the owner.

import type { AttemptKey } from "./attempt.ts";
import { type EngineDraft, fresh } from "./engine-plan.ts";
import type { GraphNode } from "./graph.ts";

export function beginUnbuilt(
  draft: EngineDraft,
  node: GraphNode,
  key: AttemptKey,
): void {
  const what = `a \`${node.kind}\` step`;
  draft.hold(fresh(key), { kind: "not-built", what });
}
