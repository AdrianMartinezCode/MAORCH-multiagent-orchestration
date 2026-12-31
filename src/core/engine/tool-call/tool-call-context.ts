import type {
  FeatureRepositories,
  Repositories,
  Store,
  Transactional,
} from "../../../ports/store/store.ts";
import type { AgentTool } from "../../agent/domain/model/agent-code.ts";
import type { AgentSpec } from "../../agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../../agent/ports/out/agent-folder.reader.ts";
import type { CapabilitySession } from "../../agent/ports/out/capability.gateway.ts";
import type { AuditEntry } from "../../gate/domain/model/audit-entry.ts";
import type { ThreadContext } from "../../gate/domain/model/gate-input.ts";
import type { ActionPolicy } from "../../gate/ports/out/action.policy.ts";
import type { AuditLog } from "../../gate/ports/out/audit.log.ts";
import type {
  Message,
  NewMessage,
} from "../../message/domain/model/message.ts";
import type { AnnounceEndedThreadsPort } from "../../message/ports/in/announce-ended-threads.port.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { ThreadReader } from "../../message/ports/out/thread.reader.ts";
import type { NewQuestion } from "../../question/domain/model/question.ts";
import type { Clock } from "../../shared/clock.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import type { IdGenerator } from "../../shared/id.generator.ts";
import type { TaskChange } from "../../task/domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../../task/ports/in/apply-task-changes.port.ts";
import type {
  ApprovalUseCases,
  EntityDeps,
  TaskReads,
  TurnAgentQueries,
} from "../entity-use-cases.ts";
import type { EffectSink, ToolPath } from "./interceptor.ts";

/**
 * What a tool call reaches through its context: approvals, the task
 * operations, and the repositories features own.
 */
export type FeatureToolRepositories = Pick<
  MessageQueue,
  "get" | "enqueue" | "maxAttempts" | "fail" | "cancelThread"
> &
  Transactional &
  Pick<Repositories, "approvals" | "questions" | "tasks"> &
  Pick<ThreadReader, "threadMessages"> &
  FeatureRepositories;

/** What a turn's end writes to, until the runners move to `engine` (E7). */
export type CommitRepositories = Pick<MessageQueue, "complete"> &
  AuditLog &
  Store;

/**
 * What the plugin tools of an agent with `manages_plugins` need to reach the
 * registry: the inputs of `pluginsDeps` (ADR 0160). Unset on a server with no
 * registry file.
 */
export type PluginsEnv = {
  file: string;
  serverRoot: string;
  /** What `plugins remove` reads and commits in (ADR 0154). */
  store: Transactional & Pick<Repositories, "tasks">;
  tasks: {
    applyTaskChanges: ApplyTaskChangesPort;
    announceEndedThreads: AnnounceEndedThreadsPort;
  };
  clock: Clock;
  events?: EventPublisher;
};

/** The task of the trigger's thread, read from the store (ADR 0160). */
export type TaskContext = { id: string; workspace?: string };

export type ToolCallContext = {
  trigger: Message;
  spec: AgentSpec;
  agent: AgentFolderReader;
  gate: ActionPolicy;
  /** Fresh ids for what the call creates, such as a task (ADR 0142). */
  ids: IdGenerator;
  /** The time, for what the call records (ADR 0142). */
  clock: Clock;
  /** The trigger's thread, for the limit rules (ADR 0035). */
  thread: ThreadContext;
  /** Where an `ask` is recorded and a grant used (ADR 0037). */
  approvals: ApprovalUseCases;
  /** Only for the tools of features whose entity is not migrated yet (E8, E9). */
  store: FeatureToolRepositories;
  events?: EventPublisher;
  /** The task reads the task and feedback tools use. */
  tasks: TaskReads;
  /** Native turns buffer audit rows for the commit; agentbus writes them at once. */
  audit: (entry: AuditEntry) => void;
  outgoing: NewMessage[];
  /** Questions to the human, held like `outgoing` until the turn commits (ADR 0055). */
  questions: NewQuestion[];
  /** Task changes, held like `outgoing` until the turn commits (ADR 0065). */
  taskOps: TaskChange[];
  /** Tools from the agent's `agent.ts` (ADR 0082). */
  tools?: Map<string, AgentTool>;
  /** The native turn's capability servers (ADR 0100). */
  capabilities?: CapabilitySession;
  /** Where the call came in; `native` when unset (ADR 0128). */
  path?: ToolPath;
  /** Records the effects the chain's execute stage performed (ADR 0128). */
  effects?: EffectSink;
  /** The plugin registry's inputs, for the plugin tools (ADR 0160). */
  plugins?: PluginsEnv;
  /** The task this turn works on, for the plugin tools (ADR 0160). */
  task?: TaskContext;
} & Omit<EntityDeps, "agents"> & { agents: TurnAgentQueries };
