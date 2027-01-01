// The scorecards leave out every task of an eval run. A request with many
// targets lists those tasks once and gives the list to each facts query; the
// facts must be the ones the query finds on its own.
import type Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteDecisionReader } from "../../../src/adapters/out/sqlite/sqlite-decision.reader.ts";
import {
  SCORECARD_FACTS_SQL,
  SqliteScorecardReader,
} from "../../../src/features/evals/adapters/out/sqlite/sqlite-scorecard.reader.ts";
import { profileOf } from "../../../src/features/evals/domain/model/eval-role.ts";
import type { ScorecardScope } from "../../../src/features/evals/domain/model/scorecard-fact.ts";
import { plansOf } from "../../history-db.ts";
import { scorecardsView, type ViewInput } from "./scorecards-view.ts";

let db: Database.Database;
let store: SqliteScorecardReader;
const at = (n: number) => new Date(Date.UTC(2026, 11, 1, n)).toISOString();

beforeEach(() => {
  db = openDatabase(":memory:");
  store = new SqliteScorecardReader(db);
  const task = db.prepare(
    `INSERT INTO tasks (id, agent, requested_by, parent_task_id, thread, input, state, team, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'task:' || ?, 'do', 'completed', ?, ?, ?)`,
  );
  const add = (id: string, agent: string, by: string, parent?: string) => {
    const n = (db.prepare("SELECT count(*) AS n FROM tasks").get() as Count).n;
    task.run(id, agent, by, parent ?? null, id, "dev", at(n), at(n));
    db.prepare(
      `INSERT INTO questions (id, agent, thread, message_id, question, options_json, multiple, status, created_at)
       VALUES (?, ?, ?, 'm', 'q', '[]', 0, 'answered', ?)`,
    ).run(`q_${id}`, agent, `task:${id}`, at(n));
  };
  const result = db.prepare(
    `INSERT INTO eval_results (id, run_id, case_id, trial, task_id, dimension, verdict, grader, created_at)
     VALUES (?, ?, ?, 0, ?, 'outcome', 'pass', 'g', ?)`,
  );
  add("real", "lead", "human");
  add("real_sub", "builder", "lead", "real");
  add("judged", "builder", "human");
  result.run("r1", null, "real", "judged", at(1));
  add("trial", "lead", "evals:e_1");
  add("trial_sub", "builder", "lead", "trial");
  add("trial_deep", "builder", "builder", "trial_sub");
  add("ended", "builder", "human");
  result.run("r2", "e_1", "case-1", "ended", at(2));
  add("judge", "eval-judge", "evals:e_1");
});
afterEach(() => db.close());

type Count = { n: number };
const SCOPES: ScorecardScope[] = [
  { kind: "agent", id: "builder" },
  { kind: "agent", id: "lead" },
  { kind: "agent", id: "eval-judge" },
  { kind: "team", id: "dev" },
];

describe("evalTaskIds", () => {
  it("lists trials, their subtasks and ended trials, not judged real tasks", () => {
    expect(store.evalTaskIds().sort()).toEqual(
      ["ended", "judge", "trial", "trial_deep", "trial_sub"].sort(),
    );
  });

  it.each(SCOPES)("gives $kind $id the same facts as without it", (scope) => {
    const ids = store.evalTaskIds();
    for (const since of [undefined, at(1)]) {
      const facts = store.facts(scope, since, ids);
      expect(facts).toEqual(store.facts(scope, since));
    }
  });

  it("is read once for a view of many targets", () => {
    let reads = 0;
    const lists: unknown[] = [];
    const specs = ["builder", "lead"].map((id) => ({ id, dir: id }));
    const input = {
      specs,
      teams: [],
      profiles: specs.map((s) => ({
        name: profileOf(s as ViewInput["specs"][number]),
        scorecard: [],
        dimensions: [],
        rubrics: [],
      })),
      profileLoadErrors: [],
      versions: { commits: () => [] },
      evalLabels: { list: () => [] },
      judgedItems: { items: () => [] },
      scorecardFacts: {
        evalTaskIds: () => {
          reads++;
          return store.evalTaskIds();
        },
        facts: (
          ...[scope, since, ids]: Parameters<SqliteScorecardReader["facts"]>
        ) => {
          lists.push(ids);
          return store.facts(scope, since, ids);
        },
        sampledGrades: () => [],
      },
    } as unknown as ViewInput;
    scorecardsView(input);
    expect(reads).toBe(1);
    expect(lists).toHaveLength(2);
    expect(lists.every((ids) => Array.isArray(ids))).toBe(true);
  });
});

describe("the facts query", () => {
  it("finds subtasks, questions and approvals by index", () => {
    const plan = plansOf(db, () =>
      db
        .prepare(SCORECARD_FACTS_SQL)
        .all({ id: "builder", team: 0, since: null }),
    );
    expect(plan.filter((d) => /^SCAN [qp]\b/.test(d))).toEqual([]);
    expect(plan.filter((d) => /^SEARCH k USING AUTOMATIC/.test(d))).toEqual([]);
    for (const index of [
      "tasks_parent",
      "questions_thread",
      "approvals_thread",
    ])
      expect(plan.some((d) => d.includes(index))).toBe(true);
  });

  it("finds a verdict's checkers and makers without scanning tasks", () => {
    const plan = plansOf(db, () =>
      db
        .prepare(SCORECARD_FACTS_SQL)
        .all({ id: "builder", team: 0, since: null }),
    );
    // `m` also names messages, and a task joined by its id: not sibling lookups.
    const lines = plan.filter(
      (d) =>
        /^(SCAN|SEARCH) [sm]\b/.test(d) &&
        !/messages_thread|sqlite_autoindex_tasks_1/.test(d),
    );
    for (const alias of ["s", "m"])
      expect(lines.some((d) => d.split(" ")[1] === alias)).toBe(true);
    expect(lines.filter((d) => !d.includes("tasks_parent"))).toEqual([]);
  });
});
