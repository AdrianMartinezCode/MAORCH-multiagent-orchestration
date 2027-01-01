import type { RecordTaskEventCommand } from "../../../src/core/task/commands/record-task-event/record-task-event.command.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskEvent } from "../../../src/core/task/domain/model/task-event.ts";
import type { FindTaskChainQuery } from "../../../src/core/task/queries/find-task-chain/find-task-chain.query.ts";
import type { FindThreadTaskQuery } from "../../../src/core/task/queries/find-thread-task/find-thread-task.query.ts";
import type { GetTaskQuery } from "../../../src/core/task/queries/get-task/get-task.query.ts";
import type {
  Feedback,
  FeedbackAction,
  FeedbackQuery,
  NewFeedback,
  ReadResult,
} from "../../../src/features/feedback/domain/model/feedback.ts";
import {
  DEFAULT_REACTION_SETTINGS,
  type FeedbackStatus,
  type ReactionSettings,
  type Resolution,
} from "../../../src/features/feedback/domain/model/feedback-values.ts";
import type { FeedbackRepository } from "../../../src/features/feedback/ports/out/feedback.repository.ts";
import type { ReactionReadRepository } from "../../../src/features/feedback/ports/out/reaction-read.repository.ts";
import type { ReactionSettingsRepository } from "../../../src/features/feedback/ports/out/reaction-settings.repository.ts";
import type { Topic } from "../../../src/features/memory/domain/model/topic.ts";
import type {
  ListScopeTopicsPort,
  ScopeTopics,
} from "../../../src/features/memory/ports/in/list-scope-topics.port.ts";
import type { ListScopeTopicsQuery } from "../../../src/features/memory/queries/list-scope-topics/list-scope-topics.query.ts";
import { aTask } from "../fakes/a-task.ts";

export const NOW = Date.parse("2026-01-02T10:00:00.000Z");
export const clock = { now: () => NOW };

export function aFeedback(over: Partial<Feedback> = {}): Feedback {
  return {
    id: "fb_00000001",
    taskId: "t_1",
    agent: "worker",
    givenBy: "human",
    source: "user",
    rating: "bad",
    categories: [],
    status: "new",
    actions: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

export class FakeFeedbackRepository implements FeedbackRepository {
  readonly rows = new Map<string, Feedback>();

  seed(over: Partial<Feedback> = {}): Feedback {
    return this.store(aFeedback(over));
  }
  get(id: string): Feedback | null {
    return this.rows.get(id) ?? null;
  }
  of(taskId: string, givenBy: Feedback["givenBy"]): Feedback | null {
    return (
      this.all().find((f) => f.taskId === taskId && f.givenBy === givenBy) ??
      null
    );
  }
  list(q: FeedbackQuery = {}): Feedback[] {
    return this.all()
      .filter(
        (f) =>
          (!q.givenBy || f.givenBy === q.givenBy) &&
          (!q.agent || f.agent === q.agent) &&
          (!q.taskId || f.taskId === q.taskId) &&
          (!q.status || f.status === q.status),
      )
      .reverse()
      .slice(0, q.limit ?? Number.POSITIVE_INFINITY);
  }
  byTriageTask(taskId: string): Feedback | null {
    return this.all().find((f) => f.triageTaskId === taskId) ?? null;
  }
  upsert(f: NewFeedback): Feedback {
    const id =
      this.of(f.taskId, f.givenBy)?.id ??
      `fb_${String(this.rows.size + 1).padStart(8, "0")}`;
    const at = new Date(NOW).toISOString();
    return this.store({
      ...f,
      id,
      actions: [],
      createdAt: at,
      updatedAt: at,
    });
  }
  setTriage(
    id: string,
    triageTaskId: string | null,
    status: FeedbackStatus,
  ): Feedback {
    const { triageTaskId: _old, ...rest } = this.must(id);
    return this.store({
      ...rest,
      status,
      ...(triageTaskId ? { triageTaskId } : {}),
    });
  }
  addAction(id: string, action: FeedbackAction): Feedback {
    const f = this.must(id);
    return this.store({ ...f, actions: [...f.actions, action] });
  }
  resolve(id: string, status: Resolution, resolution: string): Feedback {
    return this.store({ ...this.must(id), status, resolution });
  }
  all(): Feedback[] {
    return [...this.rows.values()];
  }
  private must(id: string): Feedback {
    const f = this.rows.get(id);
    if (!f) throw new Error(`no feedback ${id}`);
    return f;
  }
  private store(f: Feedback): Feedback {
    this.rows.set(f.id, f);
    return f;
  }
}

export class FakeReactionSettings implements ReactionSettingsRepository {
  constructor(public stored: ReactionSettings = DEFAULT_REACTION_SETTINGS) {}
  get(): ReactionSettings {
    return this.stored;
  }
  put(settings: ReactionSettings): void {
    this.stored = settings;
  }
}

export class FakeReactionReads implements ReactionReadRepository {
  readonly claimed = new Set<string>();
  readonly results: ReadResult[] = [];
  readonly days: string[] = [];
  /** Calls made today before the test. */
  used = 0;

  claim(key: string): boolean {
    if (this.claimed.has(key)) return false;
    this.claimed.add(key);
    return true;
  }
  finish(_key: string, result: ReadResult): void {
    this.results.push(result);
  }
  callsToday(dayUtc: string): number {
    this.days.push(dayUtc);
    return (
      this.used +
      this.results.filter((r) => r.outcome !== "no_candidate").length
    );
  }
}

/** Any in port: keeps what it was asked and answers with `answer`. */
export class FakePort<I, O> {
  readonly calls: I[] = [];
  constructor(public answer: (input: I) => O) {}
  execute(input: I): O {
    this.calls.push(input);
    return this.answer(input);
  }
}

export class FakeRatedTopics implements ListScopeTopicsPort {
  constructor(public role: Topic[] = []) {}
  execute({ repo, scope }: ListScopeTopicsQuery): ScopeTopics {
    const folder = scope === "project" && !repo ? null : scope;
    return { folder, topics: folder === "role" ? this.role : [] };
  }
}

export const aTopic = (name: string, notes: string[]): Topic => ({
  name,
  description: `about ${name}`,
  always: false,
  modified: null,
  notes,
});

/** A finished task of `worker`, asked for by the human. */
export const doneTask = (over: Partial<Task> = {}): Task =>
  aTask({ requestedBy: "human", state: "completed", result: "done", ...over });

export const triageTask = (over: Partial<Task> = {}): Task =>
  aTask({ id: "t_triage", agent: "curator", ...over });

/** The task ports over one set of tasks. */
export function taskPorts(...tasks: Task[]) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const chain = (id: string): Task[] => {
    const t = byId.get(id);
    if (!t) return [];
    return [t, ...(t.parentTaskId ? chain(t.parentTaskId) : [])];
  };
  return {
    byId,
    findTaskChain: new FakePort((q: FindTaskChainQuery) => chain(q.id)),
    getTask: new FakePort(
      (q: GetTaskQuery): { task: Task; events: TaskEvent[] } => {
        const task = byId.get(q.id);
        if (!task) throw new Error(`no task ${q.id}`);
        return { task, events: [] };
      },
    ),
    findThreadTask: new FakePort(
      (q: FindThreadTaskQuery): Task | null =>
        [...byId.values()].find((t) => t.thread === q.thread) ?? null,
    ),
    recordTaskEvent: new FakePort((_c: RecordTaskEventCommand): void => {}),
  };
}
