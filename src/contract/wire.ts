// Every type the page (web/src) reads from the server, type-only (ADR 0142).
// The page imports server types only from src/contract/.

export type {
  GraphEdge,
  GraphNode,
  Subconversation,
  ThreadGraph,
} from "../core/message/domain/model/thread-graph.ts";
export type { CatalogView } from "../core/model/domain/model/model-catalog.ts";
export type { NameKind } from "../core/model/domain/model/model-name.ts";
export type { LiveEvent, LiveEventBody } from "../core/shared/live-event.ts";
export type { InstanceMetrics } from "../core/turn/domain/model/instance-metrics.ts";
export type { LiveTurn } from "../core/turn/domain/model/live-turn.ts";
export type { TurnMetrics } from "../core/turn/domain/model/turn-metrics.ts";

import type { MemoryView } from "../features/memory/domain/model/agent-memory.ts";

export type { MemoryTopicView } from "../features/memory/domain/model/agent-memory.ts";
export type { MemoryOverview } from "../features/memory/domain/model/memory-overview.ts";
export type {
  ClaudeIndexEntry,
  ClaudeNote,
  ClaudeNotes,
} from "../features/memory/domain/model/personal-notes.ts";

import type { AgentDetails as CoreAgentDetails } from "./views.ts";

/** `GET /api/agents/:id` with the views features add to it (ADR 0132). */
export type AgentDetails = CoreAgentDetails & { memory: MemoryView };

export type { Approval } from "../core/approval/domain/model/approval.ts";
export type { AuditEntry } from "../core/gate/domain/model/audit-entry.ts";
export type { LogRow } from "../core/gate/domain/model/log-row.ts";
export type {
  Message as Envelope,
  StoredMessage,
} from "../core/message/domain/model/message.ts";

import type { ThreadSummary as CoreThreadSummary } from "../core/message/domain/model/thread.ts";
import type { RunLabel } from "../core/workflow/domain/model/workflow-run.ts";

/** `GET /api/threads`: a thread with the run its newest workflow task is in. */
export type ThreadSummary = CoreThreadSummary & Partial<RunLabel>;
export type { BudgetRow } from "../core/metrics/domain/model/metrics-budgets.ts";
export type { FailureRow } from "../core/metrics/domain/model/metrics-failures.ts";
export type {
  MetricsBy,
  MetricsCells,
  MetricsResult,
  MetricsRow,
} from "../core/metrics/domain/model/metrics-rollup.ts";
export type {
  MetricsBucket,
  SeriesPoint,
} from "../core/metrics/domain/model/metrics-series.ts";
export type { MetricsTurnRow } from "../core/metrics/domain/model/metrics-turn.ts";
export type { Attempt } from "../core/model/domain/model/model-call.ts";
export type { Question } from "../core/question/domain/model/question.ts";
export type { TablePage } from "../core/shared/db-table.reader.ts";
export type { DbTable } from "../core/shared/db-tables.ts";

import type { Task as CoreTask } from "../core/task/domain/model/task.ts";

/** A task as the routes answer it, with the run its input names (ADR 0115). */
export type Task = CoreTask & Partial<RunLabel>;
export type { TaskEvent } from "../core/task/domain/model/task-event.ts";
export type { TaskState } from "../core/task/domain/model/task-state.ts";
export type {
  SubagentRun,
  SubagentUse,
} from "../core/turn/domain/model/subagent.ts";
export type { TurnStep } from "../core/turn/domain/model/turn-step.ts";
export type {
  LoopFile,
  LoopSettings,
} from "../core/workflow/domain/model/kinds/verification-loop.ts";
// The verification-loop kind's view (ADR 0119).
export type {
  LoopIteration,
  LoopOutcome,
  LoopRunView,
  VerificationLoopView,
  VerifierCheck,
} from "../core/workflow/domain/model/loop-run.ts";
export type {
  Finding,
  Verdict,
} from "../core/workflow/domain/model/loop-verdict.ts";
// The adaptive kind's plan view (ADR 0120).
export type {
  AdaptiveKindView,
  PlanStepView,
  PlanView,
} from "../features/plans/domain/model/plan-progress.ts";
export type { PluginView } from "../features/plugins/domain/model/plugin-view.ts";

import type { PluginView as ListedPlugin } from "../features/plugins/domain/model/plugin-view.ts";

/** `GET /api/plugins`: the shape of `PluginListingView` in the plugins feature's route. */
export type PluginListing = { plugins: ListedPlugin[] };

export type {
  TeamView,
  WorkflowDetailView as WorkflowDetail,
  WorkflowListingView as WorkflowListing,
  WorkflowRowView as WorkflowRow,
  WorkflowRunView as WorkflowRun,
  WorkflowStepView as WorkflowStep,
} from "./views.ts";
