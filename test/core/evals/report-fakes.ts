import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type {
  Team,
  TeamLoad,
} from "../../../src/core/agent/domain/model/team.ts";
import type { FindAgentPort } from "../../../src/core/agent/ports/in/find-agent.port.ts";
import type { LoadTeamsPort } from "../../../src/core/agent/ports/in/load-teams.port.ts";
import type { FindAgentQuery } from "../../../src/core/agent/queries/find-agent/find-agent.query.ts";
import type { Message } from "../../../src/core/message/domain/model/message.ts";
import type { IdGenerator } from "../../../src/core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import type { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type {
  TaskChange,
  TaskChangeResult,
} from "../../../src/core/task/domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../../../src/core/task/ports/in/apply-task-changes.port.ts";
import type { EvalRun } from "../../../src/features/evals/domain/model/eval-run.ts";
import type {
  Report,
  ReportClose,
} from "../../../src/features/evals/domain/model/report.ts";
import type { EvalTaskReader } from "../../../src/features/evals/ports/out/eval-task.reader.ts";
import type { ReportRepository } from "../../../src/features/evals/ports/out/report.repository.ts";

export class FakeAgents implements FindAgentPort {
  constructor(private readonly specs: AgentSpec[] = []) {}

  execute(query: FindAgentQuery): AgentSpec | null {
    return this.specs.find((s) => s.id === query.id) ?? null;
  }
}

export function aTeam(over: Partial<Team> = {}): Team {
  return {
    id: "dev",
    name: "Dev",
    description: "",
    lead: "boss",
    members: ["boss", "worker"],
    workflowNames: [],
    charter: "",
    dir: "/r/teams/dev",
    ...over,
  };
}

export class FakeTeams implements LoadTeamsPort {
  constructor(private readonly teams: Team[] = []) {}

  execute(): TeamLoad {
    return { teams: this.teams, errors: [] };
  }
}

export class SeqIds implements Pick<IdGenerator, "uuid" | "taskId"> {
  private uuids = 0;
  private tasks = 0;

  uuid(): string {
    this.uuids += 1;
    return `u${this.uuids}`;
  }

  taskId(): string {
    this.tasks += 1;
    return `t_${this.tasks}`;
  }
}

export function aReport(over: Partial<Report> = {}): Report {
  return {
    id: "rp_1",
    target: "worker",
    tasks: [],
    kind: "bug",
    what: "it broke",
    expected: null,
    reporter: "human",
    signal: null,
    fromTask: null,
    replyThread: null,
    status: "open",
    investigationTask: null,
    verdict: null,
    severity: null,
    summary: null,
    createdAt: "1970-01-01T00:00:00.000Z",
    closedAt: null,
    ...over,
  };
}

export class FakeReports
  implements
    Pick<
      ReportRepository,
      | "add"
      | "get"
      | "list"
      | "since"
      | "fromTask"
      | "openInvestigation"
      | "relinkStale"
      | "setInvestigation"
      | "close"
    >
{
  /** What `openInvestigation` answers. */
  running: string | null = null;
  readonly relinked: [string, string][] = [];
  readonly listed: Parameters<ReportRepository["list"]>[0][] = [];

  constructor(public rows: Report[] = []) {}

  add(report: Report): void {
    this.rows.push(report);
  }

  get(id: string): Report | null {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  list(filter: Parameters<ReportRepository["list"]>[0]): Report[] {
    this.listed.push(filter);
    return this.rows;
  }

  since(target: string, since: string): Report[] {
    return this.rows.filter((r) => r.target === target && r.createdAt >= since);
  }

  fromTask(taskId: string): Report[] {
    return this.rows.filter((r) => r.fromTask === taskId);
  }

  openInvestigation(): string | null {
    return this.running;
  }

  relinkStale(target: string, taskId: string): string[] {
    this.relinked.push([target, taskId]);
    return [];
  }

  setWorkflowProblem(id: string, summary: string): void {
    this.rows = this.rows.map((r) => (r.id === id ? { ...r, summary } : r));
  }

  setInvestigation(ids: string[], taskId: string): void {
    this.rows = this.rows.map((r) =>
      ids.includes(r.id)
        ? { ...r, status: "investigating", investigationTask: taskId }
        : r,
    );
  }

  close(id: string, close: ReportClose): string[] {
    const task = this.get(id)?.investigationTask ?? null;
    const closed = this.rows
      .filter(
        (r) =>
          r.status !== "closed" &&
          (r.id === id || (task !== null && r.investigationTask === task)),
      )
      .map((r) => r.id);
    this.rows = this.rows.map((r) =>
      closed.includes(r.id) ? { ...r, ...close, status: "closed" } : r,
    );
    return closed;
  }
}

/** Task ids and who requested the root of each. */
export class FakeEvalTasks
  implements Pick<EvalTaskReader, "exists" | "rootRequester">
{
  constructor(private readonly requesters: Record<string, string> = {}) {}

  exists(taskId: string): boolean {
    return taskId in this.requesters;
  }

  rootRequester(taskId: string): string | null {
    return this.requesters[taskId] ?? null;
  }
}

/** Says whether work is running inside it, and how often it ran. */
export class TrackedUnitOfWork implements UnitOfWork {
  inside = false;
  runs = 0;

  run<T>(work: () => T): T {
    this.inside = true;
    this.runs += 1;
    try {
      return work();
    } finally {
      this.inside = false;
    }
  }
}

export class FakeTaskChanges implements ApplyTaskChangesPort {
  readonly applied: { changes: TaskChange[]; inside: boolean }[] = [];

  constructor(
    private readonly unitOfWork: TrackedUnitOfWork,
    private readonly queued: Message[] = [],
  ) {}

  execute(command: ApplyTaskChangesCommand): TaskChangeResult {
    this.applied.push({
      changes: command.changes,
      inside: this.unitOfWork.inside,
    });
    return { queued: this.queued, cancelled: [] };
  }
}

export function anEvalRun(id: string): EvalRun {
  return {
    id,
    target: "worker",
    suite: "regression",
    kind: "regression",
    gitSha: null,
    dirty: false,
    trials: 1,
    status: "completed",
    costUsd: 0,
    createdBy: "eval-lead",
    startedAt: "2026-01-01T00:00:00.000Z",
    endedAt: null,
    pid: null,
    host: null,
  };
}
