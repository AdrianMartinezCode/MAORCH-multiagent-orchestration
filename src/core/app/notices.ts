// Notices for outside sessions that follow tasks, agents and threads
// (ADR 0118): read from the stored logs after each subscriber's cursor, so a
// restart loses nothing. Actionable ones wake the session's Stop hook.

import { registry } from "../../features/registry.ts";
import type { Clock } from "../../ports/clock.ts";
import type { Definitions } from "../../ports/definitions.ts";
import type { Repositories, Transactional } from "../../ports/store/store.ts";
import type {
  Subscriber,
  SubscriberState,
  Subscription,
  SubscriptionLevel,
} from "../../ports/store/subscription.ts";
import { CheckAgentExistsQuery } from "../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import { Approval } from "../approval/domain/model/approval.ts";
import type { Caller } from "../domain/caller.ts";
import { DomainError } from "../shared/domain.error.ts";
import { RefusedError } from "../shared/refused.error.ts";
import { Task } from "../task/domain/model/task.ts";
import type { TaskEvent } from "../task/domain/model/task-event.ts";
import { milestoneLine } from "../task/domain/model/task-milestone.ts";
import type { AgentUseCases } from "./act.ts";

/** Every notice line starts with this, so a session can tell them apart. */
export const NOTICE_PREFIX = "[agentbus]";

export type Notice = { line: string; wakes: boolean };

/** Longest the notices route waits, below an MCP or hook client's patience. */
export const MAX_NOTICE_WAIT_SECONDS = 25;

/** Events looked at per check; the rest wait for the next one. */
const SCAN_LIMIT = 2000;
const PAGE = 500;

/** What notices read: tasks, subscriptions and what waits on the human. */
export type NoticeStore = Transactional &
  Pick<Repositories, "tasks" | "subscriptions" | "approvals" | "questions">;

/** A session id as Claude Code writes it; anything else is refused. */
export const isSessionId = (s: string): boolean =>
  /^[A-Za-z0-9_-]{1,64}$/.test(s);

const clip = (text: string, max: number) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** The chain above the task, if `caller` created it or one above it. */
function readableChain(
  store: NoticeStore,
  caller: Caller,
  task: Task,
): Task[] | null {
  const chain = store.tasks.chain(task.id);
  return chain.some((t) => t.requestedBy === caller) ? chain : null;
}

/** Whether a subscription target covers the task (its chain given). */
function covers(target: string, chain: Task[]): boolean {
  const task = chain[0] as Task;
  const [kind, ...rest] = target.split(":");
  const id = rest.join(":");
  if (kind === "task") return chain.some((t) => t.id === id);
  if (kind === "agent") return task.agent === id;
  if (kind === "thread") return task.thread === id || task.replyThread === id;
  return false;
}

/** The subscriptions covering a task the caller may read; empty otherwise. */
function matching(
  store: NoticeStore,
  caller: Caller,
  subs: Subscription[],
  task: Task,
): Subscription[] {
  const chain = readableChain(store, caller, task);
  return chain ? subs.filter((s) => covers(s.target, chain)) : [];
}

/** Whether the event needs the session: a question, or the task ended. */
function actionable(e: TaskEvent): boolean {
  if (e.type === "task.state") {
    return (
      e.data.state === "input-required" ||
      Task.isFinal(e.data.state as Task["state"])
    );
  }
  return e.type === "run.stalled" && e.data.resumed !== true;
}

/** What checking a target reads of the definitions. */
export type NoticeDeps = {
  definitions: Definitions;
  agents: Pick<AgentUseCases, "exists">;
};

/**
 * Checks and normalizes a target: `task:<id>` (or a bare `t_…`) the caller
 * may read, `agent:<id>` that exists, or `thread:task:<id>` of such a task.
 */
export function parseTarget(
  store: NoticeStore,
  deps: NoticeDeps,
  caller: Caller,
  raw: string,
): string {
  const target = raw.trim().startsWith("t_")
    ? `task:${raw.trim()}`
    : raw.trim();
  const [kind, ...rest] = target.split(":");
  const id = rest.join(":");
  const readable = (taskId: string) => {
    const task = store.tasks.get(taskId);
    if (!task || !readableChain(store, caller, task)) {
      throw new RefusedError(`no task ${taskId} of yours`, "not_found");
    }
  };
  if (kind === "task" && id) {
    readable(id);
    return target;
  }
  if (kind === "agent" && id) {
    if (!deps.agents.exists.execute(new CheckAgentExistsQuery(id))) {
      throw new RefusedError(`no agent ${id}`, "not_found");
    }
    return target;
  }
  if (kind === "thread" && id) {
    const taskId = Task.idOf(id);
    if (!taskId) {
      throw new RefusedError(
        "you may follow only the threads of your tasks: thread:task:<id>",
        "invalid",
      );
    }
    readable(taskId);
    return target;
  }
  throw new RefusedError(
    `bad target '${raw}': task:<id>, agent:<id> or thread:task:<id>`,
    "invalid",
  );
}

export const LEVELS: readonly SubscriptionLevel[] = ["actionable", "all"];

/** Subscribes, starting a new subscriber at the latest task event. */
export function subscribe(
  store: NoticeStore,
  who: Subscriber,
  target: string,
  level: SubscriptionLevel = "actionable",
): Subscription {
  return store.subscriptions.subscribe(
    who,
    target,
    level,
    store.tasks.latestCursor(),
  );
}

export type Claim = {
  subscribe: { target: string; level?: SubscriptionLevel }[];
  unsubscribe: string[];
};

/**
 * Moves what a session did through a bridge that sent no session id onto
 * that session (ADR 0124): its Stop hook read the calls from the session's
 * own transcript. A new subscriber starts where the shared one stands, so
 * events since the call are not lost. Targets the caller may not follow are
 * skipped. Returns the targets now followed and dropped.
 */
export function claimSubscriptions(
  store: NoticeStore,
  deps: NoticeDeps,
  who: Subscriber,
  claim: Claim,
): { subscribed: string[]; unsubscribed: string[]; skipped: string[] } {
  const shared: Subscriber = { caller: who.caller, session: "" };
  const out = {
    subscribed: [] as string[],
    unsubscribed: [] as string[],
    skipped: [] as string[],
  };
  return store.transaction(() => {
    const start =
      store.subscriptions.state(shared)?.taskCursor ??
      store.tasks.latestCursor();
    for (const { target: raw, level } of claim.subscribe) {
      let target: string;
      try {
        target = parseTarget(store, deps, who.caller, raw);
      } catch (e) {
        if (!(e instanceof DomainError)) throw e;
        out.skipped.push(raw);
        continue;
      }
      // A task that ended was told already, or will be told on the shared subscriber.
      const taskId = target.startsWith("task:") ? target.slice(5) : null;
      const task = taskId ? store.tasks.get(taskId) : null;
      if (task && Task.isFinal(task.state)) {
        out.skipped.push(target);
        continue;
      }
      store.subscriptions.subscribe(who, target, level ?? "actionable", start);
      store.subscriptions.unsubscribe(shared, target);
      out.subscribed.push(target);
    }
    for (const raw of claim.unsubscribe) {
      const target = raw.trim().startsWith("t_")
        ? `task:${raw.trim()}`
        : raw.trim();
      const a = store.subscriptions.unsubscribe(who, target);
      const b = store.subscriptions.unsubscribe(shared, target);
      if (a || b) out.unsubscribed.push(target);
    }
    return out;
  });
}

type Pending = {
  notices: Notice[];
  next: SubscriberState;
  /** Whether every event up to the store's latest was looked at. */
  complete: boolean;
};

/** On the end of a task the caller created itself: the features' hints (ADR 0126, 0128). */
function featureHint(caller: string, task: Task, e: TaskEvent): string {
  const state = e.type === "task.state" ? e.data.state : undefined;
  if (task.requestedBy !== caller) return "";
  const hints = registry.externalParts.flatMap((p) =>
    p.noticeHint ? [p.noticeHint] : [],
  );
  return (state === "completed" || state === "failed") && hints.length > 0
    ? ` (${hints.join("; ")})`
    : "";
}

/** What the session has not been told yet; null when it follows nothing. */
export function pendingNotices(
  store: NoticeStore,
  who: Subscriber,
): Pending | null {
  const subs = store.subscriptions.list(who);
  const state = store.subscriptions.state(who);
  if (subs.length === 0 || !state) return null;
  const notices: Notice[] = [];
  const tasks = new Map<string, { task: Task; subs: Subscription[] } | null>();
  const lookup = (taskId: string) => {
    if (!tasks.has(taskId)) {
      const task = store.tasks.get(taskId);
      const subsFor = task ? matching(store, who.caller, subs, task) : [];
      tasks.set(
        taskId,
        task && subsFor.length > 0 ? { task, subs: subsFor } : null,
      );
    }
    return tasks.get(taskId) ?? null;
  };

  let cursor = state.taskCursor;
  let scanned = 0;
  let complete = false;
  while (scanned < SCAN_LIMIT) {
    const events = store.tasks.eventsSince(cursor, PAGE);
    if (events.length === 0) {
      complete = true;
      break;
    }
    for (const e of events) {
      const hit = lookup(e.taskId);
      const line = hit && milestoneLine(hit.task, e);
      if (hit && line) {
        notices.push({
          line: `${NOTICE_PREFIX} ${line}${featureHint(who.caller, hit.task, e)}`,
          wakes: actionable(e) || hit.subs.some((s) => s.level === "all"),
        });
      }
    }
    cursor = events.at(-1)?.cursor ?? cursor;
    scanned += events.length;
    if (events.length < PAGE) {
      complete = true;
      break;
    }
  }

  // Approvals and questions waiting in the threads of followed tasks.
  const told = new Set(state.told);
  const waiting = new Set<string>();
  const inTask = (thread: string) => {
    const taskId = Task.idOf(thread);
    return taskId ? lookup(taskId) : null;
  };
  for (const a of store.approvals.pending()) {
    waiting.add(a.id);
    const hit = inTask(a.thread);
    if (!hit || told.has(a.id)) continue;
    notices.push({
      line: `${NOTICE_PREFIX} [${a.agent} · ${hit.task.id}] approval needed: ${clip(Approval.summarize(a), 160)} (approval ${a.id}: decide_approval if the human granted it to you, otherwise the human decides on the page)`,
      wakes: true,
    });
    told.add(a.id);
  }
  for (const q of store.questions.pending()) {
    waiting.add(q.id);
    const hit = inTask(q.thread);
    if (!hit || told.has(q.id)) continue;
    const options = q.options.length
      ? ` options: ${q.options.join(" | ")}`
      : "";
    notices.push({
      line: `${NOTICE_PREFIX} [${q.agent} · ${hit.task.id}] asks the human: "${clip(q.question, 200)}"${clip(options, 160)} (only the human answers: on the page at /tasks/${hit.task.id}, or with pnpm cli answer ${q.id}; relay their answer with answer_question for them to confirm)`,
      wakes: true,
    });
    told.add(q.id);
  }
  return {
    notices,
    next: {
      taskCursor: cursor,
      told: [...told].filter((id) => waiting.has(id)),
    },
    complete,
  };
}

/**
 * Marks everything pending as told and returns its lines. A followed task
 * that has ended is dropped once its last notice went out.
 */
export function deliverNotices(store: NoticeStore, who: Subscriber): string[] {
  return store.transaction(() => {
    const pending = pendingNotices(store, who);
    if (!pending) return [];
    store.subscriptions.advance(who, pending.next);
    if (pending.complete) {
      for (const s of store.subscriptions.list(who)) {
        if (!s.target.startsWith("task:")) continue;
        const task = store.tasks.get(s.target.slice("task:".length));
        if (!task || Task.isFinal(task.state)) {
          store.subscriptions.unsubscribe(who, s.target);
        }
      }
    }
    return pending.notices.map((n) => n.line);
  });
}

/** What waits on the session now in what it follows, regardless of what it was told. */
export function waitingNow(store: NoticeStore, who: Subscriber): string[] {
  const subs = store.subscriptions.list(who);
  if (subs.length === 0) return [];
  const out: string[] = [];
  const covered = (task: Task | null) =>
    task !== null && matching(store, who.caller, subs, task).length > 0;
  for (const task of store.tasks.list({ limit: 500 })) {
    if (task.state === "input-required" && covered(task)) {
      out.push(
        `task ${task.id} (${task.agent}) asks a question: get_task, then reply_task`,
      );
    }
  }
  const taskOf = (thread: string) => store.tasks.ofThread(thread);
  for (const a of store.approvals.pending()) {
    if (covered(taskOf(a.thread))) {
      out.push(
        `approval ${a.id} (${a.agent}): ${clip(Approval.summarize(a), 120)}`,
      );
    }
  }
  for (const q of store.questions.pending()) {
    if (covered(taskOf(q.thread))) {
      out.push(
        `question ${q.id} to the human (${q.agent}): ${clip(q.question, 120)}`,
      );
    }
  }
  return out;
}

export type WaitResult = { subscribed: boolean; notices: string[] };

/**
 * Waits up to `waitSeconds` for a notice that wakes, then delivers every
 * pending one. Returns at once for a session that follows nothing.
 */
export async function waitNotices(
  store: NoticeStore,
  who: Subscriber,
  opts: {
    waitSeconds: number;
    pollMs?: number;
    signal?: AbortSignal;
    clock: Clock;
  },
): Promise<WaitResult> {
  const { clock } = opts;
  const until =
    clock.now() + Math.min(opts.waitSeconds, MAX_NOTICE_WAIT_SECONDS) * 1000;
  for (;;) {
    const pending = pendingNotices(store, who);
    if (!pending) return { subscribed: false, notices: [] };
    // A backlog past one scan is delivered as is, so later events get looked at.
    if (pending.notices.some((n) => n.wakes) || !pending.complete) {
      return { subscribed: true, notices: deliverNotices(store, who) };
    }
    if (clock.now() >= until || opts.signal?.aborted) {
      return { subscribed: true, notices: [] };
    }
    await clock.sleep(opts.pollMs ?? 1000, opts.signal).catch(() => {});
  }
}
