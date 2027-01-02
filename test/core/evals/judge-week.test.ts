// Weekly judging (docs/plan/evals-labelling/weekly-judging.md): the real use
// cases over a real store in a temporary file; only the task service is faked,
// and it writes real task rows.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteDecisionReader } from "../../../src/adapters/out/sqlite/sqlite-decision.reader.ts";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import { sqliteEvalsRepository } from "../../../src/features/evals/adapters/out/sqlite/evals-repositories.ts";
import { AwaitEvalTaskUseCase } from "../../../src/features/evals/commands/await-eval-task/await-eval-task.use-case.ts";
import { JudgeItemUseCase } from "../../../src/features/evals/commands/judge-item/judge-item.use-case.ts";
import { JudgeSampleCommand } from "../../../src/features/evals/commands/judge-sample/judge-sample.command.ts";
import { JudgeSampleUseCase } from "../../../src/features/evals/commands/judge-sample/judge-sample.use-case.ts";
import { JudgeWeekCommand } from "../../../src/features/evals/commands/judge-week/judge-week.command.ts";
import { JudgeWeekUseCase } from "../../../src/features/evals/commands/judge-week/judge-week.use-case.ts";
import { DEFAULT_JUDGE_TIMEOUT_MS } from "../../../src/features/evals/domain/model/judge.ts";
import { WEEKLY_REQUESTER } from "../../../src/features/evals/domain/model/judge-week.ts";
import { ListSamplePicksUseCase } from "../../../src/features/evals/queries/list-sample-picks/list-sample-picks.use-case.ts";
import { ListWeekItemsQuery } from "../../../src/features/evals/queries/list-week-items/list-week-items.query.ts";
import { ListWeekItemsUseCase } from "../../../src/features/evals/queries/list-week-items/list-week-items.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";

const WEEK = "2026-12-14"; // the Monday of the last full week
const WEDNESDAY = "2026-12-23T10:00:00.000Z"; // in the week after it
const IN_WEEK = "2026-12-15T10:00:00.000Z";
const FINAL = ["completed", "failed", "canceled"];

type Db = ReturnType<typeof openDatabase>;
type TaskRow = {
  id: string;
  requested_by: string;
  input: string;
  state: Task["state"];
  budget_usd: number | null;
  cost_usd: number;
  result: string | null;
};

let root: string;
let db: Db;
let repos: ReturnType<typeof sqliteEvalsRepository>;
let clock: FakeClock;
/** The judged task's id of every judge task made, in order. */
let made: string[];
/** Judged tasks whose judge task fails. */
let broken: Set<string>;
let costUsd: number;
let sha: string;
/** While true, every wait on a judge task stays open until released. */
let hold: boolean;
let held: (() => void)[];
/** While true, a wait leaves an open judge task as it is. */
let stuck: boolean;
let seq: number;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "evals-judge-week-"));
  db = openDatabase(join(root, "store.db"));
  repos = sqliteEvalsRepository(db, new SqliteDecisionReader(db));
  repos.labelJobs.setSettings({ enabled: true });
  clock = new FakeClock();
  clock.time = Date.parse(WEDNESDAY);
  made = [];
  broken = new Set();
  costUsd = 0.01;
  sha = "sha1";
  hold = false;
  held = [];
  stuck = false;
  seq = 0;
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true });
});

const now = () => new Date(clock.now()).toISOString();
const judgedOf = (input: string) => /result of (\w+)/.exec(input)?.[1] ?? "";

function insertTask(over: {
  id: string;
  agent: string;
  requestedBy: string;
  input?: string;
  state?: string;
  budgetUsd?: number;
  costUsd?: number;
  result?: string;
  createdAt?: string;
}): void {
  const at = over.createdAt ?? now();
  db.prepare(
    `INSERT INTO tasks (id, agent, requested_by, thread, input, state, budget_usd, cost_usd, result, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    over.id,
    over.agent,
    over.requestedBy,
    `task:${over.id}`,
    over.input ?? "do it",
    over.state ?? "completed",
    over.budgetUsd ?? null,
    over.costUsd ?? 0,
    over.result ?? null,
    at,
    at,
  );
}

const taskRow = (id: string) =>
  db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as TaskRow;

/** A finished task of `agent`, created at `createdAt`. */
const seed = (id: string, createdAt = IN_WEEK, agent = "writer") =>
  insertTask({
    id,
    agent,
    requestedBy: "human",
    result: `result of ${id}`,
    createdAt,
  });

/** A weekly judge task of this week that has already cost `usd`. */
const spent = (usd: number) =>
  insertTask({
    id: `t_spent_${++seq}`,
    agent: "eval-judge",
    requestedBy: WEEKLY_REQUESTER,
    input: "an earlier item",
    costUsd: usd,
  });

const taskService = {
  createTask: {
    execute: async (c: {
      caller: string;
      agent: string;
      input: string;
      budgetUsd?: number;
    }) => {
      const id = `t_judge_${++seq}`;
      insertTask({
        id,
        agent: c.agent,
        requestedBy: c.caller,
        input: c.input,
        state: "working",
        ...(c.budgetUsd !== undefined && { budgetUsd: c.budgetUsd }),
      });
      made.push(judgedOf(c.input));
      return aTask({ id, agent: c.agent });
    },
  },
  waitForTask: {
    execute: async (q: object) => {
      const { caller, id } = q as { caller: string; id: string };
      // As GetTask: only the one who made a task may read it.
      if (taskRow(id).requested_by !== caller) throw new Error("not your task");
      if (hold) await new Promise<void>((resolve) => held.push(resolve));
      let row = taskRow(id);
      if (!stuck && !FINAL.includes(row.state)) {
        const fails = broken.has(judgedOf(row.input));
        db.prepare(
          "UPDATE tasks SET state = ?, cost_usd = ?, result = ? WHERE id = ?",
        ).run(
          fails ? "failed" : "completed",
          fails ? 0 : costUsd,
          fails ? null : JSON.stringify({ reasoning: "ok", verdict: "pass" }),
          id,
        );
        row = taskRow(id);
      }
      return aTask({
        id,
        agent: "eval-judge",
        state: row.state,
        costUsd: row.cost_usd,
        ...(row.result !== null && { result: row.result }),
      });
    },
  },
  cancelTask: {
    execute: async ({ taskId }: { taskId: string }) => {
      db.prepare("UPDATE tasks SET state = 'canceled' WHERE id = ?").run(
        taskId,
      );
      return aTask({ id: taskId, state: "canceled" });
    },
  },
};

const rubrics = {
  find: (name: string) => ({
    name,
    description: name,
    text: `# ${name}`,
    sha,
  }),
};

/** New instances over the same store, as after a server start. */
function server(by = "week", rubricsUsed = rubrics) {
  let n = 0;
  const ids = { shortId: () => `${by}_${++seq}_${++n}` };
  const findAgent = {
    execute: ({ id }: { id: string }) =>
      ({
        id,
        model: "groq-oss",
        evalProfile: "writer",
        labelsEvals: false,
      }) as unknown as AgentSpec,
  };
  const judgeItem = new JudgeItemUseCase(
    rubricsUsed,
    findAgent,
    repos.judgedItems,
    {
      execute: ({ ref }) => {
        const [taskId = "", name = ""] = ref.split(":");
        return {
          taskId,
          agent: "writer",
          input: "do it",
          result: `result of ${taskId}`,
          trajectory: [],
          rubric: { name, sha, text: "" },
        };
      },
    },
    taskService.createTask,
    new AwaitEvalTaskUseCase(
      taskService.waitForTask,
      taskService.cancelTask,
      clock,
    ),
    repos.judgeTasks,
  );
  const picks = new ListSamplePicksUseCase(
    repos.judgedItems,
    rubricsUsed,
    {
      all: () => [
        {
          name: "writer",
          description: "writer",
          scorecard: [],
          dimensions: [],
          rubrics: ["overall"],
        },
      ],
    },
    findAgent,
  );
  const week = new JudgeWeekUseCase(
    repos.labelJobs,
    repos.judgeWeeks,
    repos.judgeTasks,
    new ListWeekItemsUseCase(picks, repos.judgedItems, rubricsUsed),
    repos.judgedItems,
    judgeItem,
    repos.evalRuns,
    clock,
    ids,
  );
  const sample = new JudgeSampleUseCase(
    picks,
    repos.evalRuns,
    repos.judgedItems,
    judgeItem,
    clock,
    ids,
    1,
  );
  return {
    tick: () => week.execute(new JudgeWeekCommand()),
    hand: () =>
      sample.execute(
        new JudgeSampleCommand(undefined, "2026-12-14T00:00:00.000Z"),
      ),
  };
}

/** `times` calls, one after the other, of one instance. */
async function ticks(times: number, on = server()) {
  for (let i = 0; i < times; i++) await on.tick();
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const rows = () =>
  db
    .prepare(
      "SELECT id, task_id, verdict, reason FROM eval_results ORDER BY rowid",
    )
    .all() as {
    id: string;
    task_id: string;
    verdict: string;
    reason: string;
  }[];
const week = () => repos.judgeWeeks.find(WEEK);

/** A judge row of an earlier sample. */
const oldRow = (taskId: string, at: string, createdAt: string) =>
  repos.evalRuns.addResult({
    id: `er_old_${taskId}`,
    runId: null,
    caseId: "real",
    trial: 0,
    taskId,
    dimension: "overall",
    verdict: "pass",
    value: null,
    grader: `judge:overall@${at}`,
    reason: "",
    createdAt,
    judgeModel: "groq-oss",
    resultHash: null,
  });

describe("JudgeWeekUseCase", () => {
  it("judges at most one item a call, as the weekly requester, in a row of no run", async () => {
    seed("a");
    seed("b");
    await server().tick();
    expect(made).toEqual(["a"]);
    expect(
      db
        .prepare("SELECT requested_by FROM tasks WHERE agent = 'eval-judge'")
        .all(),
    ).toEqual([{ requested_by: WEEKLY_REQUESTER }]);
    expect(db.prepare("SELECT * FROM eval_results").all()).toMatchObject([
      {
        run_id: null,
        case_id: "real",
        trial: 0,
        task_id: "a",
        dimension: "overall",
        grader: "judge:overall@sha1",
        verdict: "pass",
      },
    ]);
  });

  it("stores a finished week once and never reopens it", async () => {
    seed("a");
    seed("b");
    await ticks(4);
    expect(made).toEqual(["a", "b"]);
    expect(week()).toEqual({
      week: WEEK,
      finishedAt: WEDNESDAY,
      items: 2,
      done: 2,
      failed: 0,
    });

    // A new rubric version would make both stale; the week stays finished.
    sha = "sha2";
    await ticks(3);
    expect(made).toEqual(["a", "b"]);
  });

  it("takes only tasks created from Monday 00:00 to the next Monday 00:00", async () => {
    seed("before", "2026-12-13T23:59:59.999Z");
    seed("first", "2026-12-14T00:00:00.000Z");
    seed("last", "2026-12-20T23:59:59.999Z");
    seed("after", "2026-12-21T00:00:00.000Z");
    await ticks(5);
    expect(made).toEqual(["first", "last"]);
  });

  it("does nothing while automatic labelling is off", async () => {
    repos.labelJobs.setSettings({ enabled: false });
    seed("a");
    await ticks(3);
    expect(made).toEqual([]);
    expect(week()).toBeNull();
  });

  it("starts nothing once switched off during a week, and goes on when switched on again", async () => {
    for (const id of ["a", "b", "c"]) seed(id);
    const on = server();
    await ticks(1, on);
    repos.labelJobs.setSettings({ enabled: false });
    await ticks(3, on);
    expect(made).toEqual(["a"]);
    expect(week()).toBeNull();

    repos.labelJobs.setSettings({ enabled: true });
    await ticks(4, on);
    expect(made).toEqual(["a", "b", "c"]);
    expect(week()).toMatchObject({ items: 3, done: 3 });
  });

  it("returns at once from a call made while one is running", async () => {
    seed("a");
    seed("b");
    const on = server();
    hold = true;
    const first = on.tick();
    await flush();
    await on.tick();
    expect(made).toEqual(["a"]);
    hold = false;
    held.shift()?.();
    await first;
    expect(rows()).toHaveLength(1);
  });

  it("runs again after a call that ended in an error", async () => {
    seed("a");
    let fail = true;
    const on = server("week", {
      find: (name) => {
        if (fail) throw new Error("unreadable");
        return rubrics.find(name);
      },
    });
    await expect(on.tick()).rejects.toThrow("unreadable");
    fail = false;
    await on.tick();
    expect(made).toEqual(["a"]);
  });

  it("retries a failed item after the others and gives it up after 3 tries", async () => {
    for (const id of ["a", "b", "c"]) seed(id);
    broken.add("a");
    await ticks(8);
    expect(made).toEqual(["a", "b", "c", "a", "a"]);
    expect(week()).toMatchObject({ items: 3, done: 2, failed: 1 });
  });

  it("goes on after a restart with the same tries and judges no item again", async () => {
    seed("a");
    seed("b");
    broken.add("a");
    for (let i = 0; i < 6; i++) await server().tick();
    expect(made).toEqual(["a", "b", "a", "a"]);
    expect(rows()).toHaveLength(4);
    expect(week()).toMatchObject({ done: 1, failed: 1 });
  });

  it("waits after a restart on the judge task still open, and writes one row", async () => {
    seed("a");
    hold = true;
    void server().tick(); // the server stops while this one waits
    await flush();
    hold = false;
    await server().tick();
    expect(made).toEqual(["a"]);
    expect(rows()).toMatchObject([{ task_id: "a", verdict: "pass" }]);
  });

  it("waits on the open judge task at the cap, and starts no other", async () => {
    seed("a");
    seed("b");
    hold = true;
    void server().tick();
    await flush();
    spent(4.8); // with the open task's budget the week is over $5
    hold = false;
    costUsd = 0.2;
    await ticks(3);
    expect(made).toEqual(["a"]);
    expect(rows()).toMatchObject([{ task_id: "a", verdict: "pass" }]);
    expect(week()).toMatchObject({ items: 2, done: 1, failed: 0 });
  });

  it("starts no judge task and writes no row while spent and open reach the cap", async () => {
    seed("a");
    spent(4);
    insertTask({
      id: "t_open",
      agent: "eval-judge",
      requestedBy: WEEKLY_REQUESTER,
      input: "another item",
      state: "working",
      budgetUsd: 1,
    });
    await ticks(2);
    expect(made).toEqual([]);
    expect(rows()).toEqual([]);
    expect(week()).toBeNull();
  });

  it("judges only the last full week when the server was down on Monday", async () => {
    clock.time = Date.parse("2026-12-24T10:00:00.000Z"); // a Thursday
    seed("earlier", "2026-12-08T10:00:00.000Z");
    seed("last");
    await ticks(3);
    expect(made).toEqual(["last"]);
    expect(week()).toMatchObject({ items: 1 });
    expect(repos.judgeWeeks.find("2026-12-07")).toBeNull();
  });

  it("makes one judge task when a hand sample starts while the weekly one is open, and adds no second row", async () => {
    seed("a");
    hold = true;
    const tick = server().tick();
    await flush();
    const hand = server("hand").hand();
    await flush();
    hold = false;
    held[1]?.(); // the hand sample's wait ends first
    await expect(hand).resolves.toMatchObject({ judged: 1, costUsd: 0 });
    held[0]?.();
    await tick;
    expect(made).toEqual(["a"]);
    expect(rows().map((r) => r.id)).toEqual([
      expect.stringMatching(/^er_hand_/),
    ]);
  });

  it("waits on the judge task of a hand sample, and adds no row after the sample's", async () => {
    seed("a");
    hold = true;
    const hand = server("hand").hand();
    await flush();
    const tick = server().tick();
    await flush();
    hold = false;
    held[0]?.();
    await hand;
    held[1]?.();
    await tick;
    expect(made).toEqual(["a"]);
    expect(rows().map((r) => r.id)).toEqual([
      expect.stringMatching(/^er_hand_/),
    ]);
  });

  it("adds no second row for the failed judge task a hand sample already wrote", async () => {
    seed("a");
    broken.add("a");
    hold = true;
    const hand = server("hand").hand();
    await flush();
    const tick = server().tick();
    await flush();
    hold = false;
    held[0]?.();
    await hand;
    held[1]?.();
    await tick;
    expect(made).toEqual(["a"]);
    expect(rows()).toMatchObject([
      { verdict: "unknown", reason: expect.stringMatching(/^judge task t_/) },
    ]);
  });

  it("judges the stale pairs from before the week's end after the week's items", async () => {
    const old = "2026-11-02T10:00:00.000Z";
    for (const id of ["stale", "current", "newer"]) seed(id, old);
    oldRow("stale", "sha0", "2026-11-03T10:00:00.000Z");
    oldRow("current", "sha1", "2026-11-03T10:00:00.000Z");
    oldRow("newer", "sha0", "2026-12-22T10:00:00.000Z"); // after the week's end
    seed("a");
    seed("graded");
    oldRow("graded", "sha1", "2026-12-16T10:00:00.000Z");
    seed("b", "2026-12-16T10:00:00.000Z");
    await ticks(6);
    expect(made).toEqual(["a", "b", "stale"]);
  });

  it("ends the week capped at $5, a failed judge task charged its whole budget", async () => {
    for (const id of ["a", "b", "c", "d", "e"]) seed(id);
    broken.add("a");
    costUsd = 1.55; // 0.35 for the failed one and 3 times 1.55 are $5
    await ticks(7);
    expect(made).toEqual(["a", "b", "c", "d"]);
    expect(week()).toMatchObject({ items: 5, done: 3, failed: 0 });
  });

  it("gives a judge task no more than what is left of the week's $5", async () => {
    seed("a");
    spent(4.8);
    await server().tick();
    const row = db
      .prepare("SELECT budget_usd FROM tasks WHERE id LIKE 't_judge_%'")
      .get() as { budget_usd: number };
    expect(row.budget_usd).toBeCloseTo(0.2);
  });

  it("does not limit the week to the 40 items of a hand-made call", async () => {
    for (let agent = 0; agent < 9; agent++) {
      for (let i = 0; i < 5; i++) seed(`a${agent}_${i}`, IN_WEEK, `w${agent}`);
    }
    await ticks(46);
    expect(made).toHaveLength(45);
    expect(week()).toMatchObject({ items: 45, done: 45 });
  });
});

/** Starts a call that waits on its judge task and is not released by this. */
async function startHeld<T>(
  call: () => Promise<T>,
): Promise<{ done: Promise<T> }> {
  hold = true;
  const done = call();
  await flush();
  return { done };
}

/** The first judge task ends with no one to write its row. */
function endJudgeTask(state: "completed" | "failed" = "completed"): string {
  hold = false;
  const { id } = db
    .prepare("SELECT id FROM tasks WHERE id LIKE 't_judge_%' ORDER BY rowid")
    .get() as { id: string };
  db.prepare(
    "UPDATE tasks SET state = ?, cost_usd = ?, result = ?, updated_at = ? WHERE id = ?",
  ).run(
    state,
    state === "completed" ? costUsd : 0,
    state === "completed"
      ? JSON.stringify({ reasoning: "ok", verdict: "pass" })
      : null,
    now(),
    id,
  );
  return id;
}

describe("a judge task that ended with no row", () => {
  it("has its verdict written by the next weekly call, and is not made again", async () => {
    seed("a");
    await startHeld(server().tick); // the server stops while this one waits
    endJudgeTask();
    await server().tick();
    expect(made).toEqual(["a"]);
    expect(rows()).toMatchObject([{ task_id: "a", verdict: "pass" }]);
  });

  it("gets an unknown row when it failed, and is tried again the call after", async () => {
    seed("a");
    await startHeld(server().tick);
    const id = endJudgeTask("failed");
    const on = server();
    await on.tick();
    expect(made).toEqual(["a"]);
    expect(rows()).toMatchObject([
      { verdict: "unknown", reason: `judge task ${id} failed` },
    ]);
    await on.tick();
    expect(made).toEqual(["a", "a"]);
  });

  it("has its verdict written at the week's cap, where no task is started", async () => {
    seed("a");
    seed("b");
    await startHeld(server().tick);
    endJudgeTask();
    spent(4.99);
    const on = server();
    await on.tick();
    expect(rows()).toMatchObject([{ task_id: "a", verdict: "pass" }]);
    await on.tick();
    expect(made).toEqual(["a"]);
    expect(week()).toMatchObject({ items: 2, done: 1, failed: 0 });
  });

  it("gets one row, the weekly one, when the weekly wait ends before a hand sample's", async () => {
    seed("a");
    const tick = await startHeld(server().tick);
    const hand = await startHeld(server("hand").hand);
    hold = false;
    held[0]?.();
    await tick.done;
    held[1]?.();
    await expect(hand.done).resolves.toMatchObject({ judged: 1 });
    expect(made).toEqual(["a"]);
    expect(rows().map((r) => r.id)).toEqual([
      expect.stringMatching(/^er_week_/),
    ]);
  });

  it("is left to the hand sample that made it when the weekly wait ends first", async () => {
    seed("a");
    const hand = await startHeld(server("hand").hand);
    const tick = await startHeld(server().tick);
    hold = false;
    held[1]?.();
    await tick.done;
    expect(rows()).toEqual([]);
    held[0]?.();
    await hand.done;
    expect(made).toEqual(["a"]);
    expect(rows().map((r) => r.id)).toEqual([
      expect.stringMatching(/^er_hand_/),
    ]);
  });

  it("is taken over from a hand sample that never wrote, 60 s after its end", async () => {
    seed("a");
    await startHeld(server("hand").hand);
    endJudgeTask();
    const on = server();
    clock.time += 59_000;
    await on.tick();
    expect(rows()).toEqual([]);
    expect(made).toEqual(["a"]);

    clock.time += 60_000;
    await on.tick();
    expect(rows()).toMatchObject([
      { id: expect.stringMatching(/^er_week_/), verdict: "pass" },
    ]);
    expect(made).toEqual(["a"]);
  });
});

/**
 * Two calls wait on one judge task, which stays open past its time. Answers
 * what ends the wait of the maker (0) or of the other (1) and awaits that call.
 */
async function waitPastTheTimeout(
  maker: () => Promise<unknown>,
  other: () => Promise<unknown>,
) {
  const calls = [await startHeld(maker), await startHeld(other)];
  hold = false;
  stuck = true;
  clock.time += DEFAULT_JUDGE_TIMEOUT_MS;
  return async (i: 0 | 1) => {
    held[i]?.();
    await calls[i]?.done;
  };
}

describe("a judge task that times out with two callers waiting", () => {
  const oneRow = [
    {
      task_id: "a",
      verdict: "unknown",
      reason: expect.stringMatching(/^judge task t_judge_/),
    },
  ];

  it("gets exactly one row when the weekly wait ends before a hand sample's", async () => {
    seed("a");
    const release = await waitPastTheTimeout(
      server().tick,
      server("hand").hand,
    );
    await release(0);
    await release(1);
    expect(made).toEqual(["a"]);
    expect(rows()).toMatchObject(oneRow);
  });

  it("gets exactly one row when a hand sample's wait ends before the weekly one", async () => {
    seed("a");
    const release = await waitPastTheTimeout(
      server().tick,
      server("hand").hand,
    );
    await release(1);
    await release(0);
    expect(made).toEqual(["a"]);
    expect(rows()).toMatchObject(oneRow);
  });

  it("counts as one try when two hand samples each wrote their row", async () => {
    seed("a");
    const release = await waitPastTheTimeout(
      server("hand").hand,
      server("hand2").hand,
    );
    await release(0);
    await release(1);
    expect(made).toEqual(["a"]);
    expect(rows()).toHaveLength(2);

    stuck = false;
    broken.add("a");
    await ticks(6);
    expect(made).toEqual(["a", "a", "a"]);
    expect(week()).toMatchObject({ failed: 1 });
  });
});

describe("an open weekly task", () => {
  /**
   * The server stops while it waits on b's judge task; then "a" shows up, which
   * is picked before "b", so the open task is not the next item's.
   */
  async function openTaskBehindAnotherItem() {
    seed("b");
    await startHeld(server().tick);
    seed("a");
    const items = new ListWeekItemsUseCase(
      new ListSamplePicksUseCase(
        repos.judgedItems,
        rubrics,
        {
          all: () => [
            {
              name: "writer",
              description: "writer",
              scorecard: [],
              dimensions: [],
              rubrics: ["overall"],
            },
          ],
        },
        {
          execute: ({ id }: { id: string }) =>
            ({ id, evalProfile: "writer" }) as unknown as AgentSpec,
        },
      ),
      repos.judgedItems,
      rubrics,
    ).execute(
      new ListWeekItemsQuery(
        "2026-12-14T00:00:00.000Z",
        "2026-12-21T00:00:00.000Z",
      ),
    );
    expect(items.map((i) => i.task.id)).toEqual(["a", "b"]);
  }

  it("starts no second one when the rubric is edited, and the week finishes after it ends", async () => {
    seed("a");
    await startHeld(server().tick); // the server stops while this one waits
    sha = "sha2";
    const restarted = await startHeld(server().tick);
    expect(made).toEqual(["a"]);
    expect(rows()).toEqual([]);

    endJudgeTask();
    for (const release of held.slice(1)) release();
    await restarted.done;
    await ticks(3);
    expect(made).toEqual(["a", "a"]);
    expect(week()).toMatchObject({ items: 1, done: 1, failed: 0 });
  });

  it("is waited on when another item is next, and the week then goes on", async () => {
    await openTaskBehindAnotherItem();
    hold = false;
    await server().tick();
    expect(made).toEqual(["b"]);
    expect(rows()).toMatchObject([{ task_id: "b", verdict: "pass" }]);

    await ticks(3);
    expect(made).toEqual(["b", "a"]);
    expect(week()).toMatchObject({ items: 2, done: 2, failed: 0 });
  });

  it("is canceled at its timeout when another item is next, and the week goes on", async () => {
    await openTaskBehindAnotherItem();
    stuck = true;
    const restarted = await startHeld(server().tick);
    expect(made).toEqual(["b"]);

    clock.time += DEFAULT_JUDGE_TIMEOUT_MS;
    hold = false;
    held[1]?.();
    await restarted.done;
    const open = db
      .prepare("SELECT id, state FROM tasks WHERE id LIKE 't_judge_%'")
      .get() as { id: string; state: string };
    expect(open.state).toBe("canceled");
    expect(rows()).toMatchObject([
      {
        task_id: "b",
        verdict: "unknown",
        reason: `judge task ${open.id} working`,
      },
    ]);

    stuck = false;
    await ticks(4);
    expect(made).toEqual(["b", "a", "b"]);
    expect(week()).toMatchObject({ items: 2, done: 2, failed: 0 });
  });

  it("starts no other under the cap while it belongs to no item", async () => {
    seed("a");
    spent(4.5);
    insertTask({
      id: "t_open",
      agent: "eval-judge",
      requestedBy: WEEKLY_REQUESTER,
      input: "another item",
      state: "working",
      budgetUsd: 0.35,
    });
    await server().tick();
    expect(made).toEqual([]);
    expect(rows()).toEqual([]);
    expect(week()).toBeNull();
  });
});
