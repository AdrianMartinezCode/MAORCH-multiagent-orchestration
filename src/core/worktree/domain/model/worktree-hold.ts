// What holds an instance's worktree and commits
// (docs/plan/worktree-sweep/spec.md).

import type { StoredMessage } from "../../../message/domain/model/message.ts";
import { isEvalCaller } from "../../../shared/caller.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { InstanceName } from "./instance-name.ts";

/** Why nothing of the item may be pushed or removed, or null. */
export type HoldOf = (name: InstanceName, lastWrite: number) => string | null;

/** Why the item's commits may be a bug hunt's, or null. */
export type HuntOriginOf = (name: InstanceName) => string | null;

const DAY_MS = 86_400_000;
const KNOWN_GRACE_DAYS = 3;
const UNKNOWN_GRACE_DAYS = 14;

/**
 * The first holds: what the item's task tree alone says. They come before
 * `threadHold`, so that a thread they hold has no messages read.
 */
export function treeHold(tree: readonly Task[]): string | null {
  const evals = tree.find((t) => isEvalCaller(t.requestedBy));
  if (evals) return `its task tree was started by ${evals.requestedBy}`;
  const busy = tree.find((t) => !Task.isFinal(t.state));
  return busy ? `task ${busy.id} in its tree is ${busy.state}` : null;
}

/**
 * The holds left once the tree has none: a waiting message, an open task that
 * names the folder, then the days of grace. `task` is the thread's, null when
 * unknown here, and `tree` is its tree.
 */
export function threadHold({
  name,
  lastWrite,
  now,
  task,
  tree,
  messages,
  open,
}: {
  name: InstanceName;
  lastWrite: number;
  now: number;
  task: Task | null;
  tree: readonly Task[];
  messages: readonly StoredMessage[];
  open: readonly Task[];
}): string | null {
  const waiting = messages.find(
    (m) => m.status === "queued" || m.status === "claimed",
  );
  if (waiting) return `a message in its thread is ${waiting.status}`;
  // Not as part of a longer name; the branch name ends with the folder's.
  const folder = name.folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const named = new RegExp(`(?<![\\w-])${folder}(?![\\w-])`);
  const naming = open.find((t) =>
    named.test(`${t.input}\n${t.workspace ?? ""}`),
  );
  if (naming) return `open task ${naming.id} names ${name.folder}`;
  // The last write counts for a known task too: a restored branch is new.
  const changed = Math.max(
    lastWrite,
    ...(task
      ? tree.map((t) => Date.parse(t.updatedAt))
      : messages.map((m) => Date.parse(m.createdAt))),
  );
  const days = task ? KNOWN_GRACE_DAYS : UNKNOWN_GRACE_DAYS;
  if (now - changed >= days * DAY_MS) return null;
  if (!task) {
    return `its task is unknown to this database and it changed less than ${days} days ago`;
  }
  return changed > lastWrite
    ? `its task tree changed less than ${days} days ago`
    : `its branch or folder was written less than ${days} days ago`;
}
