// What task actions from outside a turn receive: outside Claude sessions
// through `/mcp/external` (ADR 0066) and the page. The actions themselves are
// the task's use cases (`tasks`, ADR 0206).

import type { FeatureTasks } from "../../features/types.ts";
import type { Clock } from "../../ports/clock.ts";
import type { Definitions } from "../../ports/definitions.ts";
import type { EventPublisher } from "../../ports/events.ts";
import type { Gate } from "../../ports/gate.ts";
import type { Ids } from "../../ports/ids.ts";
import type { AuditLog } from "../../ports/store/audit.ts";
import type { MessageQueue } from "../../ports/store/queue.ts";
import type {
  FeatureRepositories,
  Repositories,
  Transactional,
} from "../../ports/store/store.ts";
import type { ThreadQueries } from "../../ports/store/thread.ts";
import type { Workspace } from "../../ports/workspace.ts";
import type { CancelRegistry } from "./cancel.ts";

/**
 * What task actions, and the feature routes and tools built on them, use: the
 * queue, the audit log, transactions, the entity repositories they read and
 * the repositories features own (`FeatureRepositories`).
 */
export type ServiceStore = Pick<
  MessageQueue,
  "maxAttempts" | "enqueue" | "get" | "fail" | "cancelThread"
> &
  Transactional &
  AuditLog &
  Pick<ThreadQueries, "threadMessages"> &
  Pick<
    Repositories,
    "tasks" | "approvals" | "questions" | "subscriptions" | "externals"
  > &
  FeatureRepositories;

export type TaskServiceDeps = {
  store: ServiceStore;
  /** The task's use cases (ADR 0206). */
  tasks: FeatureTasks;
  gate: Gate;
  definitions: Definitions;
  /** Normalises the folder a new task names (ADR 0073). */
  workspace: Workspace;
  clock: Clock;
  /** Makes the ids of what is created here. */
  ids: Ids;
  events?: EventPublisher;
  /** Running turns, so a cancel stops them (ADR 0058). */
  cancels?: CancelRegistry;
  /** How often a task's event stream looks at the store; tests make it short. */
  pollMs?: number;
  /** The plugin registry file the plugin tools read and write (ADR 0154); none means this server has no registry. */
  pluginsFile?: string;
  /** Where agents' notes live, for the memory tools of outside sessions (ADR 0169); the default `data/memory` when unset. */
  memoryRoot?: string;
  /** The folder of the agents' instance worktrees when it is not the default, so an eval run finds a trial's folder (ADR 0162). */
  worktreesDir?: string;
  /** Turns the server runs at once, when this process is the server; a feature may keep its own parallel work within it (ADR 0168). */
  parallel?: number;
};
