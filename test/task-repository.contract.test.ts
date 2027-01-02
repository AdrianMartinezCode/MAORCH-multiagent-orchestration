// The behaviour every `TaskRepository` has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { NewTask, Task } from "../src/core/task/domain/model/task.ts";
import type { TaskRepository } from "../src/core/task/ports/out/task.repository.ts";
import { aTask } from "./core/fakes/a-task.ts";
import { InMemoryTaskRepository } from "./core/fakes/in-memory-task.repository.ts";
import { moveTask, seedTask, tryMoveTask } from "./support/seed-task.ts";

type Opened = { tasks: TaskRepository; close: () => void };

const implementations: [string, () => Opened][] = [
  [
    "InMemoryTaskRepository",
    () => ({ tasks: new InMemoryTaskRepository(), close: () => {} }),
  ],
  [
    "SqliteTaskRepository",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "tasks-contract-"));
      const store = new SqliteDatabase(join(dir, "agents.db"));
      return {
        tasks: store.tasks,
        close: () => {
          store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
];

const ids = (list: Task[]) => list.map((t) => t.id);

const T0 = "2030-01-01T00:00:00.000Z";
const T1 = "2030-01-02T00:00:00.000Z";
const T2 = "2030-01-03T00:00:00.000Z";

const setClock = (at: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(at));
};

describe.each(implementations)("TaskRepository contract: %s", (_name, open) => {
  let tasks: TaskRepository;
  let close: () => void;

  beforeEach(() => {
    ({ tasks, close } = open());
  });

  afterEach(() => {
    vi.useRealTimers();
    close();
  });

  const newTask = (extra: Partial<NewTask> = {}) =>
    seedTask(tasks, {
      agent: "researcher",
      requestedBy: "external:term",
      input: "compare X and Y",
      ...extra,
    });

  describe("states and events", () => {
    it("keeps the taint mark when a task without it is saved", () => {
      const { tainted: _, ...plain } = newTask({ tainted: true });
      expect(tasks.get(plain.id)?.tainted).toBe(true);
      tasks.save(plain);
      expect(tasks.get(plain.id)?.tainted).toBe(true);
      expect(newTask().tainted).toBeUndefined();
    });

    it("creates a submitted task in its own thread with seq 1", () => {
      const t = newTask({ budgetUsd: 3 });
      expect(t).toMatchObject({
        agent: "researcher",
        requestedBy: "external:term",
        state: "submitted",
        thread: `task:${t.id}`,
        budgetUsd: 3,
        costUsd: 0,
      });
      expect(t.id).toMatch(/^t_[0-9a-f]{8}$/);
      expect(t.parentTaskId).toBeUndefined();
      expect(tasks.events(t.id)).toMatchObject([
        { seq: 1, type: "task.state", data: { state: "submitted" } },
      ]);
    });

    it("keeps a task's effort and silent caller, absent when not given", () => {
      const set = newTask({ effort: "high", notifiesCaller: false });
      const plain = newTask();
      expect(tasks.get(set.id)).toMatchObject({
        effort: "high",
        notifiesCaller: false,
      });
      expect(tasks.get(plain.id)).not.toHaveProperty("effort");
      expect(tasks.get(plain.id)).not.toHaveProperty("notifiesCaller");
    });

    it("keeps a task's requested budget, absent when not given", () => {
      const set = newTask({ budgetUsd: 2, requestedBudgetUsd: 4 });
      const plain = newTask({ budgetUsd: 2 });
      expect(tasks.get(set.id)).toMatchObject({
        budgetUsd: 2,
        requestedBudgetUsd: 4,
      });
      expect(tasks.get(plain.id)).not.toHaveProperty("requestedBudgetUsd");
    });

    it("moves through states, recording each with result and error", () => {
      const t = newTask();
      moveTask(tasks, t.id, "working");
      moveTask(tasks, t.id, "input-required");
      moveTask(tasks, t.id, "working");
      const done = moveTask(tasks, t.id, "completed", {
        result: "runs/x/report.md",
      });
      expect(done.state).toBe("completed");
      expect(done.result).toBe("runs/x/report.md");
      expect(
        tasks.events(t.id).map((e) => [e.seq, e.data.state, e.data.from]),
      ).toEqual([
        [1, "submitted", undefined],
        [2, "working", "submitted"],
        [3, "input-required", "working"],
        [4, "working", "input-required"],
        [5, "completed", "working"],
      ]);
    });

    it("refuses a move the machine does not allow, and changes nothing", () => {
      const t = newTask();
      expect(() => moveTask(tasks, t.id, "completed")).toThrow(
        /is submitted, cannot become completed/,
      );
      moveTask(tasks, t.id, "canceled");
      expect(() => moveTask(tasks, t.id, "working")).toThrow(/canceled/);
      expect(tasks.get(t.id)?.state).toBe("canceled");
      expect(tasks.events(t.id)).toHaveLength(2);
      expect(() => moveTask(tasks, "t_missing", "working")).toThrow(/no task/);
    });

    it("numbers events per task and reads after a cursor", () => {
      const a = newTask();
      const b = newTask();
      tasks.append(a.id, "run.started", { run: "r1" });
      tasks.append(b.id, "run.started", { run: "r2" });
      tasks.append(a.id, "tool.called", { name: "WebSearch" });
      expect(tasks.events(a.id).map((e) => e.seq)).toEqual([1, 2, 3]);
      expect(tasks.events(b.id).map((e) => e.seq)).toEqual([1, 2]);
      expect(tasks.events(a.id, 1)).toMatchObject([
        { seq: 2, type: "run.started", data: { run: "r1" } },
        { seq: 3, type: "tool.called", data: { name: "WebSearch" } },
      ]);
      expect(tasks.events(a.id, 1, 1).map((e) => e.seq)).toEqual([2]);
      expect(tasks.events(a.id, 3)).toEqual([]);
    });

    it("limits events, with and without afterSeq", () => {
      const t = newTask();
      tasks.append(t.id, "message");
      tasks.append(t.id, "message");
      tasks.append(t.id, "message");
      expect(tasks.events(t.id, undefined, 2).map((e) => e.seq)).toEqual([
        1, 2,
      ]);
      expect(tasks.events(t.id, 1, 2).map((e) => e.seq)).toEqual([2, 3]);
    });

    it("returns every event of one type and task, past where events stops", () => {
      const a = newTask();
      const b = newTask();
      for (let n = 0; n < 210; n++) tasks.append(a.id, "tool.called", { n });
      tasks.append(a.id, "message", { n: -1 });
      tasks.append(b.id, "tool.called", { n: -2 });
      const found = tasks.eventsOfType(a.id, "tool.called");
      expect(found.map((e) => e.data.n)).toEqual([...Array(210).keys()]);
      expect(found.every((e) => e.taskId === a.id)).toBe(true);
      expect(tasks.events(a.id)).toHaveLength(200);
    });
  });

  describe("eventsSince and latestCursor", () => {
    it("starts an empty repository at cursor 0", () => {
      expect(tasks.latestCursor()).toBe(0);
      expect(tasks.eventsSince(0)).toEqual([]);
    });

    it("gives increasing cursors across tasks", () => {
      const a = newTask();
      const b = newTask();
      tasks.append(a.id, "message");
      tasks.append(b.id, "message");
      const feed = tasks.eventsSince(0);
      expect(feed.map((e) => [e.taskId, e.seq])).toEqual([
        [a.id, 1],
        [b.id, 1],
        [a.id, 2],
        [b.id, 2],
      ]);
      const cursors = feed.map((e) => e.cursor);
      expect(cursors).toEqual([...new Set(cursors)].sort((x, y) => x - y));
      expect(tasks.latestCursor()).toBe(cursors.at(-1));
    });

    it("returns only new events after latestCursor", () => {
      const t = newTask();
      const from = tasks.latestCursor();
      expect(tasks.eventsSince(from)).toEqual([]);
      tasks.append(t.id, "message", { text: "new" });
      expect(tasks.eventsSince(from)).toMatchObject([
        { taskId: t.id, seq: 2, type: "message", data: { text: "new" } },
      ]);
    });

    it("limits the events since a cursor", () => {
      const t = newTask();
      tasks.append(t.id, "message");
      tasks.append(t.id, "message");
      const first = tasks.eventsSince(0, 2);
      expect(first.map((e) => e.seq)).toEqual([1, 2]);
      const next = first.at(-1)?.cursor ?? 0;
      expect(tasks.eventsSince(next, 1).map((e) => e.seq)).toEqual([3]);
    });
  });

  describe("event data", () => {
    it("keeps its own copy of appended data", () => {
      const t = newTask();
      const from = tasks.latestCursor();
      const data = { name: "a", list: [1] };
      tasks.append(t.id, "message", data);
      data.name = "b";
      data.list.push(2);
      const stored = [{ data: { name: "a", list: [1] } }];
      expect(tasks.events(t.id, 1)).toMatchObject(stored);
      expect(tasks.eventsSince(from)).toMatchObject(stored);
    });

    it("is not changed through a returned event", () => {
      const t = newTask();
      const from = tasks.latestCursor();
      tasks.append(t.id, "message", { name: "a", list: [1] });
      for (const e of tasks.events(t.id, 1)) {
        // Written past the type, as careless code would.
        Object.assign(e.data, { name: "b" });
        if (Array.isArray(e.data.list)) e.data.list.push(2);
      }
      const stored = [{ data: { name: "a", list: [1] } }];
      expect(tasks.events(t.id, 1)).toMatchObject(stored);
      expect(tasks.eventsSince(from)).toMatchObject(stored);
    });

    it("drops undefined values", () => {
      const t = newTask();
      const from = tasks.latestCursor();
      tasks.append(t.id, "message", { kept: 1, gone: undefined });
      expect(tasks.events(t.id, 1).map((e) => Object.keys(e.data))).toEqual([
        ["kept"],
      ]);
      expect(tasks.eventsSince(from).map((e) => Object.keys(e.data))).toEqual([
        ["kept"],
      ]);
    });
  });

  describe("create", () => {
    it("uses a given id and its task thread", () => {
      const t = newTask({ id: "t_mine" });
      expect(t).toMatchObject({ id: "t_mine", thread: "task:t_mine" });
      expect(tasks.get("t_mine")).toEqual(t);
    });

    it("refuses a second task with the same id, leaving the first", () => {
      newTask({ id: "t_mine" });
      const snapshot = () => ({
        task: tasks.get("t_mine"),
        events: tasks.events("t_mine"),
        cursor: tasks.latestCursor(),
      });
      const before = snapshot();
      expect(() => newTask({ id: "t_mine", input: "other" })).toThrow();
      expect(snapshot()).toEqual(before);
    });

    it("keeps every optional field", () => {
      const optional = {
        id: "t_full",
        parentTaskId: "t_parent",
        replyThread: "thread-7",
        cause: "m_1",
        budgetUsd: 3,
        workspace: "/repo",
        team: "team:dev",
      } satisfies Partial<NewTask>;
      const t = newTask(optional);
      expect(t).toMatchObject(optional);
      expect(tasks.get("t_full")).toEqual(t);
    });

    it("leaves absent optional fields out of the task", () => {
      const t = newTask();
      const keys = Object.keys(t).sort();
      expect(keys).toEqual([
        "agent",
        "costUsd",
        "createdAt",
        "id",
        "input",
        "requestedBy",
        "state",
        "thread",
        "updatedAt",
      ]);
      expect(Object.keys(tasks.get(t.id) ?? {}).sort()).toEqual(keys);
    });

    it("generates unique ids of t_ and 8 hex", () => {
      const made = Array.from({ length: 20 }, () => newTask().id);
      for (const id of made) expect(id).toMatch(/^t_[0-9a-f]{8}$/);
      expect(new Set(made).size).toBe(made.length);
    });
  });

  describe("times", () => {
    it("takes createdAt, updatedAt and event times from the clock", () => {
      setClock(T0);
      const t = newTask();
      expect(t).toMatchObject({ createdAt: T0, updatedAt: T0 });
      setClock(T1);
      expect(tasks.append(t.id, "message").at).toBe(T1);
      expect(tasks.events(t.id).map((e) => e.at)).toEqual([T0, T1]);
    });

    it("moves updatedAt on setState", () => {
      setClock(T0);
      const t = newTask();
      setClock(T1);
      expect(moveTask(tasks, t.id, "working")).toMatchObject({
        createdAt: T0,
        updatedAt: T1,
      });
      expect(tasks.events(t.id, 1).map((e) => e.at)).toEqual([T1]);
    });

    it("moves updatedAt on addCost", () => {
      setClock(T0);
      const t = newTask();
      setClock(T2);
      tasks.addCost(t.id, 1);
      expect(tasks.get(t.id)).toMatchObject({ createdAt: T0, updatedAt: T2 });
    });

    it("lists newest first by creation time, not by call order", () => {
      setClock(T1);
      const a = newTask();
      setClock(T0);
      const b = newTask();
      expect(ids(tasks.list())).toEqual([a.id, b.id]);
    });

    it("lists children oldest first by creation time", () => {
      const root = newTask();
      setClock(T1);
      const a = newTask({ parentTaskId: root.id });
      setClock(T0);
      const b = newTask({ parentTaskId: root.id });
      expect(ids(tasks.children(root.id))).toEqual([b.id, a.id]);
    });

    it("lists workflow tasks newest first by creation time", () => {
      setClock(T1);
      const a = newTask({ input: "Workflow: a" });
      setClock(T0);
      const b = newTask({ input: "Workflow: b" });
      expect(ids(tasks.workflowTasks())).toEqual([a.id, b.id]);
    });

    it("breaks ties on the same time by creation order", () => {
      setClock(T0);
      const root = newTask();
      const a = newTask({ parentTaskId: root.id, input: "Workflow: a" });
      const b = newTask({ parentTaskId: root.id, input: "Workflow: b" });
      expect(ids(tasks.list())).toEqual([b.id, a.id, root.id]);
      expect(ids(tasks.children(root.id))).toEqual([a.id, b.id]);
      expect(ids(tasks.workflowTasks())).toEqual([b.id, a.id]);
    });
  });

  describe("lists, chains and counts", () => {
    it("walks the parent chain nearest first", () => {
      const root = newTask({ agent: "planner", requestedBy: "human" });
      const mid = newTask({ requestedBy: "planner", parentTaskId: root.id });
      const leaf = newTask({
        agent: "writer",
        requestedBy: "researcher",
        parentTaskId: mid.id,
      });
      expect(ids(tasks.chain(leaf.id))).toEqual([leaf.id, mid.id, root.id]);
      expect(tasks.chain("t_missing")).toEqual([]);
    });

    it("stops a chain at 64 tasks", () => {
      const made: string[] = [];
      for (let n = 0; n < 70; n++) {
        const parent = made.at(-1);
        made.push(
          newTask(parent === undefined ? {} : { parentTaskId: parent }).id,
        );
      }
      expect(ids(tasks.chain(made.at(-1) ?? ""))).toEqual(
        made.slice(-64).reverse(),
      );
    });

    it("stops the chain of a task that is its own parent at 64", () => {
      newTask({ id: "t_self", parentTaskId: "t_self" });
      expect(ids(tasks.chain("t_self"))).toEqual(Array(64).fill("t_self"));
    });

    it("returns only the direct children, oldest first", () => {
      const root = newTask();
      const first = newTask({ parentTaskId: root.id });
      newTask({ parentTaskId: first.id });
      const second = newTask({ parentTaskId: root.id });
      newTask();
      expect(ids(tasks.children(root.id))).toEqual([first.id, second.id]);
    });

    it("counts open tasks per caller", () => {
      const a = newTask({ requestedBy: "planner" });
      const b = newTask({ requestedBy: "planner" });
      newTask({ requestedBy: "human" });
      expect(tasks.openCount("planner")).toBe(2);
      moveTask(tasks, a.id, "working");
      moveTask(tasks, b.id, "working");
      moveTask(tasks, b.id, "input-required");
      expect(tasks.openCount("planner")).toBe(2);
      moveTask(tasks, a.id, "completed", { result: "ok" });
      expect(tasks.openCount("planner")).toBe(1);
    });

    it("adds cost, lists newest first, and filters by caller", () => {
      const a = newTask({ requestedBy: "planner" });
      const b = newTask();
      tasks.addCost(a.id, 0.25);
      tasks.addCost(a.id, 0.5);
      expect(ids(tasks.list())).toEqual([b.id, a.id]);
      expect(ids(tasks.list({ requestedBy: "planner" }))).toEqual([a.id]);
      expect(tasks.get(a.id)?.costUsd).toBe(0.75);
      expect(tasks.events(a.id)).toHaveLength(1);
    });

    it("counts every task against limit without allUnfinished", () => {
      newTask({ requestedBy: "planner" });
      const b = newTask({ requestedBy: "planner" });
      const c = newTask({ requestedBy: "planner" });
      const d = newTask();
      moveTask(tasks, c.id, "canceled");
      expect(ids(tasks.list({ limit: 2 }))).toEqual([d.id, c.id]);
      expect(ids(tasks.list({ limit: 2, requestedBy: "planner" }))).toEqual([
        c.id,
        b.id,
      ]);
    });

    it("returns every unfinished task and only limit finished ones", () => {
      const open1 = newTask();
      const done1 = newTask();
      const done2 = newTask();
      const open2 = newTask();
      const done3 = newTask();
      const open3 = newTask();
      for (const t of [done1, done2, done3]) moveTask(tasks, t.id, "canceled");
      moveTask(tasks, open2.id, "working");
      moveTask(tasks, open3.id, "working");
      moveTask(tasks, open3.id, "input-required");
      expect(ids(tasks.list({ allUnfinished: true, limit: 1 }))).toEqual([
        open3.id,
        done3.id,
        open2.id,
        open1.id,
      ]);
    });

    it("applies allUnfinished and limit within one caller's tasks", () => {
      const open1 = newTask({ requestedBy: "planner" });
      const done1 = newTask({ requestedBy: "planner" });
      const done2 = newTask({ requestedBy: "planner" });
      const otherDone = newTask();
      newTask();
      for (const t of [done1, done2, otherDone]) {
        moveTask(tasks, t.id, "canceled");
      }
      expect(
        ids(
          tasks.list({ allUnfinished: true, limit: 1, requestedBy: "planner" }),
        ),
      ).toEqual([done2.id, open1.id]);
    });

    it("lists as workflow tasks only input starting `Workflow: `", () => {
      const first = newTask({ input: "Workflow: a" });
      newTask({ input: "workflow: b" });
      newTask({ input: "Workflow:c" });
      newTask({ input: " Workflow: d" });
      newTask({ input: "run Workflow: e" });
      const last = newTask({ input: "Workflow: f" });
      expect(ids(tasks.workflowTasks())).toEqual([last.id, first.id]);
    });
  });

  describe("unknown ids", () => {
    it("reads nothing for an unknown id or caller", () => {
      newTask();
      expect(tasks.get("t_missing")).toBeNull();
      expect(tasks.ofThread("task:t_missing")).toBeNull();
      expect(tryMoveTask(tasks, "t_missing", "working")).toBeNull();
      expect(tasks.events("t_missing")).toEqual([]);
      expect(tasks.eventsOfType("t_missing", "task.state")).toEqual([]);
      expect(tasks.chain("t_missing")).toEqual([]);
      expect(tasks.children("t_missing")).toEqual([]);
      expect(tasks.openCount("external:nobody")).toBe(0);
      expect(tasks.list({ requestedBy: "external:nobody" })).toEqual([]);
    });

    it("throws on setState of an unknown task, writing nothing", () => {
      const cursor = tasks.latestCursor();
      expect(() => moveTask(tasks, "t_missing", "working")).toThrow(/no task/);
      expect(tasks.latestCursor()).toBe(cursor);
    });

    it("ignores addCost on an unknown task", () => {
      const t = newTask();
      const cursor = tasks.latestCursor();
      expect(() => tasks.addCost("t_missing", 1)).not.toThrow();
      expect(tasks.get("t_missing")).toBeNull();
      expect(tasks.list()).toEqual([t]);
      expect(tasks.latestCursor()).toBe(cursor);
    });

    it("records an event appended to an unknown task, with seq 1", () => {
      tasks.append("t_missing", "message", { text: "x" });
      expect(tasks.events("t_missing")).toMatchObject([
        { taskId: "t_missing", seq: 1, type: "message", data: { text: "x" } },
      ]);
      expect(tasks.get("t_missing")).toBeNull();
    });
  });

  describe("ofThread", () => {
    it("returns the task of a task thread", () => {
      const t = newTask();
      newTask();
      expect(tasks.ofThread(`task:${t.id}`)).toEqual(t);
    });

    it("returns null for an unknown task and for a non-task thread", () => {
      newTask();
      expect(tasks.ofThread("task:t_missing")).toBeNull();
      expect(tasks.ofThread("thread-7")).toBeNull();
    });
  });

  describe("add and save", () => {
    const expectNoEvent = (id: string) => {
      expect(tasks.events(id)).toEqual([]);
      expect(tasks.latestCursor()).toBe(0);
    };

    it("adds a task exactly as given, recording no event", () => {
      const task = aTask({
        id: "t_added",
        parentTaskId: "t_parent",
        replyThread: "thread-7",
        cause: "m_1",
        state: "completed",
        result: "report.md",
        error: "boom",
        budgetUsd: 3,
        workspace: "/repo",
        team: "team:dev",
        costUsd: 1.5,
        createdAt: T0,
        updatedAt: T1,
      });
      tasks.add(task);
      expect(tasks.get("t_added")).toEqual(task);
      expectNoEvent("t_added");
    });

    it("refuses to add a taken id, leaving the first", () => {
      const first = aTask({ id: "t_added" });
      tasks.add(first);
      expect(() =>
        tasks.add(aTask({ id: "t_added", input: "other" })),
      ).toThrow();
      expect(tasks.get("t_added")).toEqual(first);
    });

    it("saves over the stored task, unchecked and with no event", () => {
      tasks.add(aTask({ id: "t_added", state: "canceled", updatedAt: T1 }));
      const saved = aTask({
        id: "t_added",
        state: "working",
        result: "report.md",
        costUsd: 2,
        updatedAt: T2,
      });
      tasks.save(saved);
      expect(tasks.get("t_added")).toEqual(saved);
      expectNoEvent("t_added");
    });

    it("stores nothing on save of an unknown id", () => {
      tasks.save(aTask({ id: "t_missing" }));
      expect(tasks.get("t_missing")).toBeNull();
      expect(tasks.list()).toEqual([]);
      expectNoEvent("t_missing");
    });

    it("does not store workflow and step on add or save", () => {
      // A task as a route answers it, labelled with its run.
      const labels = { workflow: "ship", step: "build" };
      const task = { ...aTask({ id: "t_added" }), ...labels };
      const expectNeither = () => {
        expect(tasks.get("t_added")).not.toHaveProperty("workflow");
        expect(tasks.get("t_added")).not.toHaveProperty("step");
      };
      tasks.add(task);
      expectNeither();
      tasks.save(task);
      expectNeither();
    });
  });

  describe("move", () => {
    it("makes an allowed move, storing opts and recording a task.state event", () => {
      const a = newTask();
      const b = newTask();
      tryMoveTask(tasks, a.id, "working");
      tryMoveTask(tasks, a.id, "input-required", { question: "which X?" });
      tryMoveTask(tasks, a.id, "working");
      const done = tryMoveTask(tasks, a.id, "completed", {
        result: "report.md",
      });
      const failed = tryMoveTask(tasks, b.id, "failed", { error: "boom" });
      expect(done).toMatchObject({ state: "completed", result: "report.md" });
      expect(done).toEqual(tasks.get(a.id));
      expect(failed).toMatchObject({ state: "failed", error: "boom" });
      expect(tasks.events(a.id).slice(2)).toMatchObject([
        {
          seq: 3,
          type: "task.state",
          data: {
            state: "input-required",
            from: "working",
            question: "which X?",
          },
        },
        { seq: 4, data: { state: "working", from: "input-required" } },
        {
          seq: 5,
          type: "task.state",
          data: { state: "completed", from: "working", result: "report.md" },
        },
      ]);
    });

    it("returns null for a refused move, and changes nothing", () => {
      const fresh = newTask();
      const done = newTask();
      moveTask(tasks, done.id, "working");
      moveTask(tasks, done.id, "completed", { result: "ok" });
      const snapshot = () =>
        [fresh.id, done.id].map((id) => ({
          task: tasks.get(id),
          events: tasks.events(id),
        }));
      const before = snapshot();
      expect(
        tryMoveTask(tasks, fresh.id, "completed", { result: "no" }),
      ).toBeNull();
      expect(
        tryMoveTask(tasks, done.id, "working", { error: "no" }),
      ).toBeNull();
      expect(snapshot()).toEqual(before);
    });

    it("returns null for an unknown id without throwing or writing", () => {
      expect(tryMoveTask(tasks, "t_missing", "working")).toBeNull();
      expect(tasks.events("t_missing")).toEqual([]);
    });
  });
});
