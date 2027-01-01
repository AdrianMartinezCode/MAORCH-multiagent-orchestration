// Durable store (ADR 0002, ADR 0010): the ports. The SQLite implementation is
// `SqliteStore` in src/adapters/out/sqlite/sqlite-store.ts, one object built in
// `main/` that implements every port below. Each repository and query port, and
// the data types it names, sit in a file of this folder, one per entity.
//
// Code takes only what it uses: a role interface for the flat methods
// (`MessageQueue`, `AuditLog`, `Transactional`, the
// query ports) and `Pick<Repositories, "tasks" | ...>` for the entity
// repositories. `Store` is all of them, for the composition root and tests.

import type { ApprovalRepository } from "../../core/approval/ports/out/approval.repository.ts";
import type { ExternalCallerRepository } from "../../core/external-caller/ports/out/external-caller.repository.ts";
import type { AuditLog } from "../../core/gate/ports/out/audit.log.ts";
import type { AuditLogReader } from "../../core/gate/ports/out/audit-log.reader.ts";
import type { DecisionReader } from "../../core/gate/ports/out/decision.reader.ts";
import type { GateTraceRepository } from "../../core/gate/ports/out/gate-trace.repository.ts";
import type { TraceSettingsRepository } from "../../core/gate/ports/out/trace-settings.repository.ts";
import type { MessageQueue } from "../../core/message/ports/out/message.queue.ts";
import type { ThreadReader } from "../../core/message/ports/out/thread.reader.ts";
import type { MetricsReader } from "../../core/metrics/ports/out/metrics.reader.ts";
import type { QuestionRepository } from "../../core/question/ports/out/question.repository.ts";
import type { ScheduleRepository } from "../../core/schedule/ports/out/schedule.repository.ts";
import type { DbTableReader } from "../../core/shared/db-table.reader.ts";
import type { SubscriptionRepository } from "../../core/subscription/ports/out/subscription.repository.ts";
import type { TaskRepository } from "../../core/task/ports/out/task.repository.ts";
import type { SessionRepository } from "../../core/turn/ports/out/session.repository.ts";
import type { TurnReader } from "../../core/turn/ports/out/turn.reader.ts";
import type { TurnRepository } from "../../core/turn/ports/out/turn.repository.ts";

/** Runs several writes as one: they commit or roll back together. */
export interface Transactional {
  /** Runs `fn` in one transaction; everything in it commits or rolls back together. */
  transaction<T>(fn: () => T): T;
}

/** The entity repositories, by the name a caller reads them under. */
export interface Repositories {
  /** Approval requests and grants (ADR 0037). */
  readonly approvals: ApprovalRepository;
  /** Questions agents ask the human (ADR 0055). */
  readonly questions: QuestionRepository;
  /** Last firing per schedule (ADR 0038). */
  readonly schedules: ScheduleRepository;
  /** Committed turns and their steps (ADR 0045). */
  readonly turns: TurnRepository;
  /** Claude Code sessions per agent and thread (ADR 0025). */
  readonly sessions: SessionRepository;
  /** An agent's activity and one turn's steps (ADR 0045). */
  readonly turnReader: TurnReader;
  /** Tasks and their stored event log (ADR 0064). */
  readonly tasks: TaskRepository;
  /** Outside callers and their token hashes (ADR 0066). */
  readonly externals: ExternalCallerRepository;
  /** What outside sessions follow (ADR 0118). */
  readonly subscriptions: SubscriptionRepository;
  /** The audited decisions, as the gate pages read them (ADR 0153). */
  readonly decisions: DecisionReader;
  /** Which decisions keep a trace (ADR 0153). */
  readonly traceSettings: TraceSettingsRepository;
  /** The kept traces (ADR 0153). */
  readonly gateTraces: GateTraceRepository;
  /** The facts a metrics roll-up reads. */
  readonly metricsReader: MetricsReader;
  /** The log of messages, decisions and turns. */
  readonly logReader: AuditLogReader;
  /** The raw tables the database tab shows (ADR 0046). */
  readonly dbTables: DbTableReader;
}

/**
 * The repositories features own (ADR 0142). Core names none of them: each
 * feature adds its own in its `ports/` folder by declaration merging, and
 * builds it through the `stores` slot of its registry entry. Code that needs
 * one takes the feature's own type (`PlanRepos`, `FeedbackRepos`).
 */
// biome-ignore lint/suspicious/noEmptyInterface: open for features to merge into
export interface FeatureRepositories {}

/** Every port at once. Only `main/`, the SQLite adapter, scripts and tests name it. */
export interface Store
  extends MessageQueue,
    AuditLog,
    Transactional,
    ThreadReader,
    Repositories,
    FeatureRepositories {
  close(): void;
}
