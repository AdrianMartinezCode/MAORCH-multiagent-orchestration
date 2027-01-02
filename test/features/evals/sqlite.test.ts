// The SQL behind scorecards (ADR 0162 §2): the facts the read model counts,
// from a seeded in-memory store.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteDecisionReader } from "../../../src/adapters/out/sqlite/sqlite-decision.reader.ts";
import { sqliteEvalsRepository } from "../../../src/features/evals/adapters/out/sqlite/evals-repositories.ts";
import type { EvalsRepository } from "../../../src/features/evals/ports/out/evals.repository.ts";

type Db = ReturnType<typeof openDatabase>;

let db: Db;
let store: EvalsRepository;
let seq = 0;

beforeEach(() => {
  db = openDatabase(":memory:");
  store = sqliteEvalsRepository(db, new SqliteDecisionReader(db));
  seq = 0;
});
afterEach(() => db.close());

const at = (min: number) =>
  new Date(Date.UTC(2026, 11, 7, 10, min)).toISOString();

type TaskSeed = {
  id: string;
  agent?: string;
  parent?: string;
  team?: string;
  state?: string;
  cost?: number;
  created?: string;
  updated?: string;
  by?: string;
  input?: string;
  result?: string;
};

function task(o: TaskSeed) {
  db.prepare(
    `INSERT INTO tasks (id, agent, requested_by, parent_task_id, thread, input,
                        result, state, team, cost_usd, created_at, updated_at)
     VALUES (@id, @agent, @by, @parent, @thread, @input, @result, @state, @team,
             @cost, @created, @updated)`,
  ).run({
    id: o.id,
    input: o.input ?? "do it",
    result: o.result ?? null,
    agent: o.agent ?? "builder",
    by: o.by ?? "human",
    parent: o.parent ?? null,
    thread: `th_${o.id}`,
    state: o.state ?? "completed",
    team: o.team ?? null,
    cost: o.cost ?? 0,
    created: o.created ?? at(seq++),
    updated: o.updated ?? at(seq + 30),
  });
}

function message(taskId: string, to: string, attempts = 1, id?: string) {
  const mid = id ?? `m_${taskId}_${to}_${seq++}`;
  db.prepare(
    `INSERT INTO messages (id, thread, from_agent, to_agent, kind, body, hops,
                           status, attempts, created_at, updated_at)
     VALUES (?, ?, 'human', ?, 'task', 'x', 0, 'done', ?, ?, ?)`,
  ).run(mid, `th_${taskId}`, to, attempts, at(0), at(1));
  return mid;
}

// A committed turn: `toolCalls` tool_call steps (built-in and bus calls alike),
// one model_call step, and `busCalls` entries in tool_calls_json (a subset of the steps).
function turn(
  messageId: string,
  agent: string,
  toolCalls: number,
  busCalls = 0,
) {
  db.prepare(
    `INSERT INTO turns (message_id, agent, output_text, tool_calls_json, created_at)
     VALUES (?, ?, 'out', ?, ?)`,
  ).run(
    messageId,
    agent,
    JSON.stringify(Array(busCalls).fill({ n: 1 })),
    at(2),
  );
  const step = db.prepare(
    `INSERT INTO turn_steps (message_id, seq, kind, data_json) VALUES (?, ?, ?, '{}')`,
  );
  step.run(messageId, 0, "model_call");
  for (let i = 0; i < toolCalls; i++) step.run(messageId, i + 1, "tool_call");
}

function audit(agent: string, decision: string, messageId: string | null) {
  db.prepare(
    `INSERT INTO audit (agent, action, args_json, decision, rule, message_id, created_at)
     VALUES (?, 'bash', '{}', ?, 'r', ?, ?)`,
  ).run(agent, decision, messageId, at(3));
}

function event(taskId: string, type: string) {
  db.prepare(
    `INSERT INTO task_events (task_id, seq, type, data_json, created_at)
     VALUES (?, ?, ?, '{}', ?)`,
  ).run(taskId, seq++, type, at(4));
}

function rate(
  taskId: string,
  by: string,
  rating: string,
  updated: string,
  source = "user",
) {
  db.prepare(
    `INSERT INTO feedback (id, task_id, agent, given_by, source, rating,
                           categories_json, status, actions_json, created_at, updated_at)
     VALUES (?, ?, 'builder', ?, ?, ?, '[]', 'noted', '[]', ?, ?)`,
  ).run(`fb_${seq++}`, taskId, by, source, rating, updated, updated);
}

function evalResult(taskId: string) {
  db.prepare(
    `INSERT INTO eval_results (id, case_id, trial, task_id, dimension, verdict, grader, created_at)
     VALUES (?, 'c', 0, ?, 'success', 'pass', 'code:state', ?)`,
  ).run(`er_${seq++}`, taskId, at(5));
}

const agent = (id: string) => ({ kind: "agent", id }) as const;
const team = (id: string) => ({ kind: "team", id }) as const;

describe("scorecardFacts: which tasks", () => {
  it("returns the target agent's tasks, oldest first", () => {
    task({ id: "b2", created: at(10) });
    task({ id: "b1", created: at(5) });
    task({ id: "r1", agent: "reviewer" });
    const rows = store.scorecardFacts.facts(agent("builder"));
    expect(rows.map((r) => r.id)).toEqual(["b1", "b2"]);
    expect(rows[0]).toMatchObject({
      agent: "builder",
      state: "completed",
      createdAt: at(5),
    });
  });

  it("leaves out a task that belongs to an eval run", () => {
    task({ id: "b1" });
    task({ id: "b2" });
    evalResult("b2");
    expect(
      store.scorecardFacts.facts(agent("builder")).map((r) => r.id),
    ).toEqual(["b1"]);
  });

  it("keeps a real task the weekly sample judged", () => {
    task({ id: "b1" });
    db.prepare(
      `INSERT INTO eval_results (id, case_id, trial, task_id, dimension, verdict, grader, created_at)
       VALUES ('er_real', 'real', 0, 'b1', 'overall', 'pass', 'judge:overall@abc', ?)`,
    ).run(at(5));
    expect(
      store.scorecardFacts.facts(agent("builder")).map((r) => r.id),
    ).toEqual(["b1"]);
  });

  it("leaves out a team's whole tree when its root is an eval task", () => {
    task({ id: "R", agent: "lead", team: "dev" });
    task({ id: "C", parent: "R", team: "dev" });
    task({ id: "R2", agent: "lead", team: "dev" });
    evalResult("R");
    expect(store.scorecardFacts.facts(team("dev")).map((r) => r.id)).toEqual([
      "R2",
    ]);
  });

  it("drops tasks created before since", () => {
    task({ id: "old", created: "2026-11-01T00:00:00.000Z" });
    task({ id: "new", created: "2026-12-07T00:00:00.000Z" });
    const rows = store.scorecardFacts.facts(
      agent("builder"),
      "2026-12-01T00:00:00.000Z",
    );
    expect(rows.map((r) => r.id)).toEqual(["new"]);
  });
});

describe("the weekly sample: sampleTasks and sampledGrades", () => {
  const realRow = (
    id: string,
    taskId: string,
    grader: string,
    verdict: string,
    min: number,
  ) =>
    db
      .prepare(
        `INSERT INTO eval_results (id, case_id, trial, task_id, dimension, verdict, grader, created_at, judge_model)
         VALUES (?, 'real', 0, ?, 'overall', ?, ?, ?, 'groq-oss')`,
      )
      .run(id, taskId, verdict, grader, at(min));

  it("lists completed tasks not requested by a run and not the judge's, with whether they are rated", () => {
    task({ id: "ok" });
    task({ id: "rated" });
    rate("rated", "human", "good", at(3));
    task({ id: "open", state: "working" });
    task({ id: "trial", by: "evals:e_1" });
    task({ id: "j", agent: "eval-judge" });
    task({ id: "old", created: "2026-11-01T00:00:00.000Z" });
    const rows = store.judgedItems.candidates("2026-12-01T00:00:00.000Z");
    expect(rows.map((r) => [r.id, r.rated])).toEqual([
      ["ok", false],
      ["rated", true],
    ]);
    expect(
      store.judgedItems.candidates("2026-12-01T00:00:00.000Z", "reviewer"),
    ).toEqual([]);
  });

  it("reads the latest judge row of a real task, by scope", () => {
    task({ id: "b1" });
    task({ id: "r1", agent: "reviewer" });
    realRow("er_1", "b1", "judge:overall@aaa", "unknown", 5);
    realRow("er_2", "b1", "judge:overall@aaa", "pass", 6);
    realRow("er_3", "r1", "judge:overall@aaa", "fail", 6);
    expect(
      store.scorecardFacts
        .sampledGrades({ kind: "agent", id: "builder" })
        .map((g) => [g.taskId, g.dimension, g.verdict, g.judgeModel]),
    ).toEqual([["b1", "overall", "pass", "groq-oss"]]);
  });

  it("lists the judge rows of real tasks, oldest first, without run or code grader rows", () => {
    // Inserted out of time order; z and a share a time, so insertion decides.
    realRow("er_late", "b1", "judge:overall@bbb", "fail", 9);
    realRow("er_z", "b1", "judge:overall@aaa", "unknown", 5);
    realRow("er_a", "b2", "judge:sources@aaa", "pass", 5);
    realRow("er_code", "b1", "code:state", "pass", 6);
    store.evalRuns.addResult({
      id: "er_run",
      runId: "e_1",
      caseId: "c",
      trial: 0,
      taskId: "b3",
      dimension: "overall",
      verdict: "pass",
      value: null,
      grader: "judge:overall@aaa",
      reason: "",
      createdAt: at(7),
      judgeModel: "groq-oss",
      resultHash: null,
    });
    expect(store.judgedItems.realRows()).toEqual([
      {
        taskId: "b1",
        dimension: "overall",
        grader: "judge:overall@aaa",
        verdict: "unknown",
        reason: null,
        createdAt: "2026-12-07T10:05:00.000Z",
      },
      {
        taskId: "b2",
        dimension: "overall",
        grader: "judge:sources@aaa",
        verdict: "pass",
        reason: null,
        createdAt: "2026-12-07T10:05:00.000Z",
      },
      {
        taskId: "b1",
        dimension: "overall",
        grader: "judge:overall@bbb",
        verdict: "fail",
        reason: null,
        createdAt: "2026-12-07T10:09:00.000Z",
      },
    ]);
  });
});

describe("scorecardFacts: policy", () => {
  it("counts a deny, a stall and a retried message as 1, 0, 1, 1", () => {
    task({ id: "t1" });
    const m1 = message("t1", "builder", 2);
    message("t1", "builder", 1);
    audit("builder", "deny", m1);
    audit("builder", "allow", m1);
    // Not this agent, and not this thread: neither counts.
    audit("reviewer", "deny", m1);
    task({ id: "t2" });
    audit("builder", "deny", message("t2", "builder"));
    event("t1", "run.stalled");
    const [t1] = store.scorecardFacts
      .facts(agent("builder"))
      .filter((r) => r.id === "t1");
    expect(t1).toMatchObject({
      denials: 1,
      timeouts: 0,
      stalls: 1,
      retries: 1,
    });
  });

  it("counts timeouts apart from stalls", () => {
    task({ id: "t1" });
    event("t1", "run.timeout");
    event("t1", "run.timeout");
    event("t1", "task.created");
    const [t1] = store.scorecardFacts.facts(agent("builder"));
    expect(t1).toMatchObject({ timeouts: 2, stalls: 0 });
  });

  it("a message to another agent in the thread is not a retry", () => {
    task({ id: "t1" });
    message("t1", "reviewer", 3);
    const [t1] = store.scorecardFacts.facts(agent("builder"));
    expect(t1?.retries).toBe(0);
  });
});

describe("scorecardFacts: rating", () => {
  it("takes the requester's rating over another giver's", () => {
    task({ id: "t1", by: "human" });
    rate("t1", "external:bot", "good", at(20));
    rate("t1", "human", "bad", at(10));
    expect(store.scorecardFacts.facts(agent("builder"))[0]?.rating).toBe("bad");
  });

  it("takes the latest rating when the requester gave none", () => {
    task({ id: "t1", by: "lead" });
    rate("t1", "external:a", "good", at(10));
    rate("t1", "external:b", "mixed", at(20));
    expect(store.scorecardFacts.facts(agent("builder"))[0]?.rating).toBe(
      "mixed",
    );
  });

  it("is null for an unrated task", () => {
    task({ id: "t1" });
    expect(store.scorecardFacts.facts(agent("builder"))[0]?.rating).toBeNull();
  });

  it("does not read a reaction as a rating, even the requester's (ADR 0172)", () => {
    task({ id: "t1", by: "external:cc" });
    task({ id: "t2", by: "external:cc" });
    rate("t1", "external:cc", "good", at(10), "reaction");
    rate("t2", "external:cc", "good", at(10), "reaction");
    rate("t2", "external:other", "bad", at(20), "user");
    const facts = store.scorecardFacts.facts(agent("builder"));
    expect(facts.find((f) => f.id === "t1")?.rating).toBeNull();
    expect(facts.find((f) => f.id === "t2")?.rating).toBe("bad");
  });

  it("reads a reaction as the automatic rating, only when no explicit rating exists", () => {
    task({ id: "t1" });
    task({ id: "t2" });
    task({ id: "t3" });
    rate("t1", "external:cc", "mixed", at(10), "reaction");
    rate("t2", "external:cc", "good", at(10), "reaction");
    rate("t2", "human", "bad", at(20), "user");
    const facts = store.scorecardFacts.facts(agent("builder"));
    const of = (id: string) => facts.find((f) => f.id === id);
    expect(of("t1")).toMatchObject({ rating: null, autoRating: "mixed" });
    expect(of("t2")).toMatchObject({ rating: "bad", autoRating: null });
    expect(of("t3")).toMatchObject({ rating: null, autoRating: null });
  });
});

describe("scorecardFacts: a team's trees", () => {
  // R (6 in total, rolled up) -> C (3) -> G (1).
  function tree() {
    task({ id: "R", agent: "lead", team: "dev", cost: 6, created: at(0) });
    task({ id: "C", agent: "builder", parent: "R", team: "dev", cost: 3 });
    task({ id: "G", agent: "builder", parent: "C", team: "dev", cost: 1 });
  }

  it("has the root as its only unit, with depths 0, 1 and 2", () => {
    tree();
    const rows = store.scorecardFacts.facts(team("dev"));
    expect(rows.map((r) => r.id)).toEqual(["R"]);
    expect(rows[0]).toMatchObject({
      treeSize: 3,
      depthSum: 3,
      maxDepth: 2,
      rework: 1, // builder was tasked twice in the tree
    });
  });

  it("takes the cost of the root only", () => {
    tree();
    expect(store.scorecardFacts.facts(team("dev"))[0]?.costUsd).toBe(6);
  });

  it("makes a task a root when its parent belongs to another team", () => {
    task({ id: "R", agent: "lead", team: "dev" });
    task({ id: "X", agent: "ml-lead", parent: "R", team: "ml" });
    task({ id: "Y", agent: "builder", parent: "X", team: "ml" });
    expect(store.scorecardFacts.facts(team("dev")).map((r) => r.id)).toEqual([
      "R",
    ]);
    expect(store.scorecardFacts.facts(team("ml")).map((r) => r.id)).toEqual([
      "X",
    ]);
    // The tree of R still holds the other team's tasks.
    expect(store.scorecardFacts.facts(team("dev"))[0]?.treeSize).toBe(3);
  });

  it("passes only when every task in the tree is clean", () => {
    tree();
    audit("builder", "deny", message("G", "builder"));
    const [r] = store.scorecardFacts.facts(team("dev"));
    expect(r?.denials).toBe(1);
  });

  it("counts turns and tool calls over the tree's threads, agent by agent", () => {
    tree();
    turn(message("R", "lead"), "lead", 2);
    turn(message("C", "builder"), "builder", 3);
    turn(message("G", "builder"), "builder", 0);
    // A turn by another agent in G's thread is not G's.
    turn(message("G", "reviewer"), "reviewer", 9);
    const [r] = store.scorecardFacts.facts(team("dev"));
    expect(r).toMatchObject({ turns: 3, toolCalls: 5 });
  });

  it("counts built-in tool calls once, not only the bus calls", () => {
    tree();
    // 30 built-in calls and one bus call: the bus call is in both places.
    turn(message("G", "builder"), "builder", 31, 1);
    turn(message("C", "builder"), "builder", 4, 1);
    const [r] = store.scorecardFacts.facts(team("dev"));
    expect(r).toMatchObject({ turns: 2, toolCalls: 35 });
  });

  it("counts questions and approvals asked in the tree's threads", () => {
    tree();
    const q = db.prepare(
      `INSERT INTO questions (id, agent, thread, message_id, question, options_json,
                              multiple, status, created_at)
       VALUES (?, 'builder', ?, 'm', 'q?', '[]', 0, 'pending', ?)`,
    );
    q.run("q1", "th_C", at(1));
    q.run("q2", "th_G", at(2));
    q.run("q3", "th_elsewhere", at(3));
    db.prepare(
      `INSERT INTO approvals (id, agent, thread, message_id, action, args_json, key,
                              rule, status, created_at)
       VALUES ('a1', 'builder', 'th_R', 'm', 'bash', '{}', 'k', 'r', 'approved', ?)`,
    ).run(at(1));
    const [r] = store.scorecardFacts.facts(team("dev"));
    expect(r).toMatchObject({ questions: 2, approvals: 1 });
  });
});

describe("scorecardFacts: an agent's own tree", () => {
  it("measures policy on the task but collaboration on its descendants", () => {
    task({ id: "L", agent: "lead", cost: 4 });
    task({ id: "B", agent: "builder", parent: "L", cost: 2 });
    audit("builder", "deny", message("B", "builder"));
    const [l] = store.scorecardFacts.facts(agent("lead"));
    expect(l).toMatchObject({
      denials: 0,
      treeSize: 2,
      depthSum: 1,
      maxDepth: 1,
      rework: 0,
      costUsd: 4,
    });
  });
});

describe("scorecardFacts: the verifier's word on the first try", () => {
  const P = "P";
  function loop() {
    task({ id: P, agent: "lead", created: at(0) });
    task({ id: "T1", agent: "builder", parent: P, created: at(1) });
    task({ id: "V1", agent: "verifier", parent: P, created: at(2) });
    task({ id: "T2", agent: "builder", parent: P, created: at(3) });
    task({ id: "V2", agent: "verifier", parent: P, created: at(4) });
    db.prepare("UPDATE tasks SET result = ? WHERE id = ?").run(
      "Verdict: pass",
      "V1",
    );
    db.prepare("UPDATE tasks SET result = ? WHERE id = ?").run(
      "Verdict: fail\n- [blocking] x",
      "V2",
    );
  }

  it("gives the first task of the agent under a parent its next verifier's result", () => {
    loop();
    const rows = store.scorecardFacts.facts(agent("builder"));
    const t1 = rows.find((r) => r.id === "T1");
    const t2 = rows.find((r) => r.id === "T2");
    expect(t1?.check).toEqual({ state: "completed", result: "Verdict: pass" });
    // The rework is not a first try.
    expect(t2?.check).toBeNull();
  });

  it("is null without a verifier sibling after the task, or while it runs", () => {
    task({ id: P, agent: "lead" });
    task({ id: "V0", agent: "verifier", parent: P, created: at(0) });
    task({ id: "T1", agent: "builder", parent: P, created: at(1) });
    expect(store.scorecardFacts.facts(agent("builder"))[0]?.check).toBeNull();
    task({
      id: "V1",
      agent: "reviewer",
      parent: P,
      state: "working",
      created: at(2),
    });
    expect(store.scorecardFacts.facts(agent("builder"))[0]?.check).toBeNull();
  });

  it("is null for a task without a parent and for the checkers themselves", () => {
    loop();
    task({ id: "solo", agent: "builder" });
    const solo = store.scorecardFacts
      .facts(agent("builder"))
      .find((r) => r.id === "solo");
    expect(solo?.check).toBeNull();
    for (const r of store.scorecardFacts.facts(agent("verifier"))) {
      expect(r.check).toBeNull();
    }
  });

  it("gives no check to rework whose agent was first checked before since", () => {
    task({ id: P, agent: "lead", created: at(0) });
    task({ id: "t_x", parent: P, created: at(1) });
    task({ id: "t_r1", agent: "reviewer", parent: P, created: at(2) });
    task({ id: "t_aaaa1111", parent: P, created: at(11) });
    task({ id: "t_r2", agent: "reviewer", parent: P, created: at(12) });
    const rows = store.scorecardFacts.facts(agent("builder"), at(10));
    expect(rows.map((r) => [r.id, r.check])).toEqual([["t_aaaa1111", null]]);
  });
});

describe("scorecardFacts: which task a verdict is about", () => {
  const maker = (id: string, name = "builder"): TaskSeed => ({
    id,
    agent: name,
  });
  // Each checker's result names it, so a verdict can be traced to its task.
  const checker = (id: string, over: Partial<TaskSeed> = {}): TaskSeed => ({
    id,
    agent: "reviewer",
    result: `Verdict: pass (${id})`,
    ...over,
  });
  const branch = (id: string, name = "builder") => `agent/${name}@task@${id}`;
  const review = (...branches: string[]) =>
    `Review branch ${branches.join(" and ")} please`;

  type Row = {
    name: string;
    /** In the order they are created, under parent P unless one says another. */
    tasks: TaskSeed[];
    /** Maker task -> the checker whose verdict it holds; the others have none. */
    holds: Record<string, string>;
  };

  const rows: Row[] = [
    {
      name: "credits the builder, not the architect before it",
      tasks: [maker("t_arch", "architect"), maker("t_x"), checker("t_r1")],
      holds: { t_x: "t_r1" },
    },
    {
      name: "credits only the first builder with the first verdict through a rework loop",
      tasks: [
        maker("t_arch", "architect"),
        maker("t_x"),
        checker("t_r1"),
        maker("t_aaaa1111"),
        checker("t_r2"),
      ],
      holds: { t_x: "t_r1" },
    },
    {
      name: "gives the one verdict to the last builder when no branch is named",
      tasks: [maker("t_x"), maker("t_y"), maker("t_z"), checker("t_r1")],
      holds: { t_z: "t_r1" },
    },
    {
      name: "gives the one verdict to the last builder when all branches are named",
      tasks: [
        maker("t_x"),
        maker("t_y"),
        maker("t_z"),
        checker("t_r1", {
          input: review(branch("t_z"), branch("t_x"), branch("t_y")),
        }),
      ],
      holds: { t_z: "t_r1" },
    },
    {
      name: "counts two builders each reviewed by its branch",
      tasks: [
        maker("t_x"),
        maker("t_y"),
        checker("t_r1", { input: review(branch("t_x")) }),
        checker("t_r2", { input: review(branch("t_y")) }),
      ],
      holds: { t_x: "t_r1", t_y: "t_r2" },
    },
    {
      name: "credits nobody for the branch of a task under another parent",
      tasks: [
        { ...maker("t_other"), parent: "Q" },
        maker("t_x"),
        checker("t_r1", { input: review(branch("t_other")) }),
      ],
      holds: {},
    },
    {
      name: "credits nobody for the branch of an unknown task",
      tasks: [
        maker("t_x"),
        checker("t_r1", { input: review(branch("t_gone")) }),
      ],
      holds: {},
    },
    {
      name: "takes the later task when the base and head branches are named",
      tasks: [
        maker("t_x"),
        maker("t_y"),
        checker("t_r1", { input: review(branch("t_y"), branch("t_x")) }),
      ],
      holds: { t_y: "t_r1" },
    },
    {
      name: "ignores a second checker on the same work",
      tasks: [
        maker("t_x"),
        checker("t_r1"),
        checker("t_v1", { agent: "verifier" }),
      ],
      holds: { t_x: "t_r1" },
    },
    {
      name: "has no verdict while the earliest checker runs, even if a later one completed",
      tasks: [
        maker("t_x"),
        { id: "t_r1", agent: "reviewer", state: "working" },
        checker("t_v1", { agent: "verifier" }),
      ],
      holds: {},
    },
    {
      name: "skips a failed and a canceled checker",
      tasks: [
        maker("t_x"),
        checker("t_r1", { state: "failed" }),
        checker("t_v1", { agent: "verifier", state: "canceled" }),
        checker("t_r2"),
      ],
      holds: { t_x: "t_r2" },
    },
    {
      name: "does not let a failed checker end the first try",
      tasks: [
        maker("t_x"),
        checker("t_r1", { state: "failed" }),
        maker("t_y"),
        checker("t_r2"),
      ],
      holds: { t_y: "t_r2" },
    },
    {
      name: "keeps an unknown first verdict and leaves the rework without a check",
      tasks: [
        maker("t_x"),
        checker("t_r1", { result: "Verdict: unknown" }),
        maker("t_y"),
        checker("t_r2"),
      ],
      holds: { t_x: "t_r1" },
    },
    {
      name: "counts a suffixed branch for nobody when its task was already checked",
      tasks: [
        maker("t_x"),
        checker("t_r1"),
        maker("t_aaaa1111", "architect"),
        checker("t_r2", { input: review(`${branch("t_x")}-fix`) }),
      ],
      holds: { t_x: "t_r1" },
    },
    {
      name: "gives a suffixed branch to its task when that was never checked",
      tasks: [
        maker("t_x"),
        maker("t_aaaa1111", "architect"),
        checker("t_r1", { input: review(`${branch("t_x")}-fix`) }),
      ],
      holds: { t_x: "t_r1" },
    },
    {
      name: "counts the review of a fix builder's own branch for nobody",
      tasks: [
        maker("t_x"),
        checker("t_r1"),
        maker("t_aaaa1111"),
        checker("t_r2", { input: review(branch("t_aaaa1111")) }),
      ],
      holds: { t_x: "t_r1" },
    },
  ];

  it.each(rows)("$name", ({ tasks, holds }) => {
    task({ id: "P", agent: "lead" });
    task({ id: "Q", agent: "lead" });
    for (const t of tasks) task({ parent: "P", ...t });
    const checkers = tasks.filter(
      (t) => t.agent === "reviewer" || t.agent === "verifier",
    );
    const makers = tasks.filter((t) => !checkers.includes(t));
    const facts = [...new Set(makers.map((t) => t.agent as string))].flatMap(
      (name) => store.scorecardFacts.facts(agent(name)),
    );
    const checkOf = new Map(facts.map((f) => [f.id, f.check]));
    const expected = makers.map((m) => {
      const by = checkers.find((c) => c.id === holds[m.id]);
      return [
        m.id,
        by ? { state: "completed", result: by.result } : null,
      ] as const;
    });
    expect(makers.map((m) => [m.id, checkOf.get(m.id)])).toEqual(expected);
    for (const c of checkers) {
      if (c.result === undefined) continue;
      expect(
        facts.filter((f) => f.check?.result === c.result).length,
      ).toBeLessThanOrEqual(1);
    }
  });
});
