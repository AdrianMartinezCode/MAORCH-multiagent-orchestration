// What holds an instance's worktree and commits
// (docs/plan/worktree-sweep/spec.md).

import type { InstanceName } from "./instance-name.ts";

/** Why nothing of the item may be pushed or removed, or null. */
export type HoldOf = (name: InstanceName, lastWrite: number) => string | null;

/** Why the item's commits may be a bug hunt's, or null. */
export type HuntOriginOf = (name: InstanceName) => string | null;
