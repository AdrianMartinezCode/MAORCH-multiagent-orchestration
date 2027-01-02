// The contract of `RunRepository`, for the in-memory fake and for SQLite.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteRunRepository } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-run.repository.ts";
import { RunConflictError } from "../../../src/features/workflows/domain/errors/run-conflict.error.ts";
import {
  type Attempt,
  type AttemptState,
  type AttemptWork,
  stateMayFollow,
} from "../../../src/features/workflows/domain/model/attempt.ts";
import type { Graph } from "../../../src/features/workflows/domain/model/graph.ts";
import type {
  Execution,
  RunValues,
  WorkflowRun,
} from "../../../src/features/workflows/domain/model/run.ts";
import {
  type RunStatus,
  type StoredRun,
  statusMayFollow,
} from "../../../src/features/workflows/domain/model/stored-run.ts";
import type {
  RunFilter,
  RunRepository,
} from "../../../src/features/workflows/ports/out/run.repository.ts";
import { InMemoryRunRepository } from "../fakes/in-memory-run.repository.ts";
import { line } from "./support/check.ts";
import {
  at,
  attempt,
  graphRevision,
  started,
  storedRun,
} from "./support/stored-runs.ts";

type Store = { repo: RunRepository; close: () => void };

const stores: [string, () => Store][] = [
  [
    "InMemoryRunRepository",
    () => ({ repo: new InMemoryRunRepository(), close: () => {} }),
  ],
  [
    "SqliteRunRepository",
    () => {
      const db = openDatabase(":memory:");
      return { repo: new SqliteRunRepository(db), close: () => db.close() };
    },
  ],
];

const full = storedRun({
  id: "r2",
  made: "adapted",
  madeFrom: { id: "s0", version: 3 },
  parent: { runId: "r1", node: "a", execution: 1, item: 0, try: 2 },
  status: "ended",
  result: "success",
  budgetUsd: 1.5,
  counter: 4,
  endedAt: at(9),
});

const summaryOf = ({ state: _, ...summary }: StoredRun) => summary;

/** An object whose `__proto__` and `constructor` are own keys. */
const odd = (): RunValues =>
  JSON.parse('{"__proto__":{"a":1},"constructor":"c"}');

function expectOdd(found: unknown): void {
  expect(Object.hasOwn(found as object, "__proto__")).toBe(true);
  expect(Object.hasOwn(found as object, "constructor")).toBe(true);
  expect(found).toEqual(odd());
}

/** `started` after a revision that renamed the end. */
const revised: WorkflowRun = {
  ...started,
  revision: 1,
  graph: {
    ...line,
    nodes: line.nodes.map((n) =>
      n.kind === "end" ? { ...n, name: "shipped" } : n,
    ),
  },
};

describe.each(stores)("%s", (_, open) => {
  let store: Store;
  let repo: RunRepository;

  beforeEach(() => {
    store = open();
    repo = store.repo;
  });

  afterEach(() => {
    store.close();
  });

  const add = (...runs: StoredRun[]) => {
    for (const run of runs) repo.open(run, graphRevision(run.id, 0, run.state));
  };
  const read = (id = "r1"): StoredRun => {
    const run = repo.get(id);
    if (!run) throw new Error(`no run ${id}`);
    return run;
  };

  describe("open and get", () => {
    it("returns a run as it was opened, absent fields absent", () => {
      add(storedRun());
      expect(repo.get("r1")).toStrictEqual(storedRun());
      expect(repo.graphs("r1")).toStrictEqual([graphRevision()]);
    });

    it("returns every optional field of a run, the parent's item too", () => {
      // A nested run is opened after the one that nests it.
      add(storedRun(), full);
      expect(repo.get("r2")).toStrictEqual(full);
    });

    it("returns null for an unknown run", () => {
      expect(repo.get("nope")).toBeNull();
    });

    it("refuses an id that exists and leaves the first run", () => {
      add(storedRun());
      expect(() => add(storedRun({ ownerTask: "t2" }))).toThrow(
        RunConflictError,
      );
      expect(repo.get("r1")).toStrictEqual(storedRun());
      expect(repo.graphs("r1")).toHaveLength(1);
    });
  });

  describe("save", () => {
    const over = (run: StoredRun): StoredRun => ({
      ...run,
      status: "ended",
      result: "failed",
      budgetUsd: 2,
      endedAt: at(5),
      state: { ...run.state, countedElsewhere: 3 },
    });

    it("stores what changed and counts the write", () => {
      add(storedRun());
      const next = over(read());
      expect(repo.save(next)).toBe(true);
      expect(repo.get("r1")).toStrictEqual({ ...next, counter: 1 });
    });

    it("changes nothing for the second save of one read run", () => {
      add(storedRun());
      const run = read();
      expect(repo.save(over(run))).toBe(true);
      expect(repo.save({ ...run, status: "canceled" })).toBe(false);
      expect(repo.get("r1")).toStrictEqual({ ...over(run), counter: 1 });
    });

    it("returns false for an unknown run and stores none", () => {
      expect(repo.save(storedRun())).toBe(false);
      expect(repo.get("r1")).toBeNull();
    });
  });

  describe("graphs", () => {
    it("are all kept, and get returns the one of the state's revision", () => {
      add(storedRun());
      repo.addGraph(graphRevision("r1", 1, revised));
      expect(repo.save({ ...read(), state: revised })).toBe(true);
      expect(read().state).toEqual(revised);
      expect(repo.graphs("r1")).toStrictEqual([
        graphRevision(),
        graphRevision("r1", 1, revised),
      ]);
    });

    it("refuse a revision that the run has", () => {
      add(storedRun());
      expect(() => repo.addGraph(graphRevision("r1", 0, revised))).toThrow(
        RunConflictError,
      );
      expect(repo.graphs("r1")).toStrictEqual([graphRevision()]);
    });
  });

  describe("attempts", () => {
    beforeEach(() => {
      add(storedRun());
    });

    const task = (id: string): AttemptWork => ({ kind: "task", id });
    const ended = attempt({
      state: "ended",
      reason: "done",
      by: task("k1"),
      outcome: "done",
      outputs: { note: "x" },
      error: "late",
      costUsd: 0.25,
      startedAt: at(1),
      endedAt: at(2),
      told: true,
      reminded: true,
    });

    it("are returned whole, in the order they were added", () => {
      const second = attempt({ node: "b", item: 0 });
      repo.addAttempt(second);
      repo.addAttempt(ended);
      expect(repo.attempts("r1")).toStrictEqual([second, ended]);
      expect(repo.attempts("other")).toEqual([]);
    });

    it("are changed in place", () => {
      repo.addAttempt(attempt({ reason: "no place" }));
      repo.addAttempt(attempt({ node: "b" }));
      const next = attempt({ state: "running", by: task("k1") });
      repo.changeAttempt(next);
      expect(repo.attempts("r1")).toStrictEqual([next, attempt({ node: "b" })]);
    });

    it.each([
      ["without an item", {}],
      ["with an item", { item: 0 }],
    ])("refuse the same key twice, %s", (_, key) => {
      repo.addAttempt(attempt(key));
      expect(() => repo.addAttempt(attempt(key))).toThrow(RunConflictError);
      expect(repo.attempts("r1")).toHaveLength(1);
    });

    it("accept the same node with another execution, item or try", () => {
      for (const key of [{}, { item: 0 }, { item: 1 }, { try: 2 }]) {
        repo.addAttempt(attempt(key));
      }
      repo.addAttempt(attempt({ execution: 2 }));
      expect(repo.attempts("r1")).toHaveLength(5);
    });

    it("refuse to change an ended one", () => {
      repo.addAttempt(ended);
      expect(() => repo.changeAttempt({ ...ended, costUsd: 9 })).toThrow(
        RunConflictError,
      );
      expect(repo.attempts("r1")).toStrictEqual([ended]);
    });

    it("refuse to change an unknown one", () => {
      repo.addAttempt(attempt());
      expect(() => repo.changeAttempt(attempt({ item: 0 }))).toThrow(
        RunConflictError,
      );
      expect(repo.attempts("r1")).toStrictEqual([attempt()]);
    });

    it.each(["task", "question", "run"] as const)(
      "give a %s id to one attempt at most",
      (kind) => {
        const first = attempt({ by: { kind, id: "w1" } });
        repo.addAttempt(first);
        repo.addAttempt(attempt({ try: 2 }));
        expect(() =>
          repo.addAttempt(attempt({ try: 3, by: { kind, id: "w1" } })),
        ).toThrow(RunConflictError);
        expect(() =>
          repo.changeAttempt(attempt({ try: 2, by: { kind, id: "w1" } })),
        ).toThrow(RunConflictError);
        expect(repo.attempts("r1")).toStrictEqual([first, attempt({ try: 2 })]);
      },
    );

    it("let one message be on two attempts", () => {
      const by: AttemptWork = { kind: "message", id: "m1" };
      repo.addAttempt(attempt({ by }));
      repo.addAttempt(attempt({ try: 2, by }));
      expect(repo.attempts("r1").map((a) => a.by)).toEqual([by, by]);
    });

    it.each([
      ["task", (id: string) => repo.attemptOfTask(id)],
      ["question", (id: string) => repo.attemptOfQuestion(id)],
      ["run", (id: string) => repo.attemptOfRun(id)],
    ] as const)("are found by their %s, or null", (kind, find) => {
      const mine = attempt({ by: { kind, id: "w1" } });
      repo.addAttempt(attempt({ node: "b" }));
      repo.addAttempt(mine);
      expect(find("w1")).toStrictEqual(mine);
      expect(find("nope")).toBeNull();
    });
  });

  describe("lists", () => {
    // Opened in another order than they started.
    const late = storedRun({ id: "late", startedAt: at(3), ownerTask: "t2" });
    const early = storedRun({ id: "early", startedAt: at(1) });
    const done = storedRun({
      id: "done",
      startedAt: at(2),
      status: "ended",
      result: "success",
      endedAt: at(4),
    });
    const other = storedRun({
      id: "other",
      startedAt: at(4),
      ownerAgent: "architect",
      shape: { id: "s2", version: 1 },
      status: "canceled",
      endedAt: at(5),
    });

    beforeEach(() => {
      add(late, early, done, other);
    });

    const ids = (runs: readonly { id: string }[]) => runs.map((r) => r.id);

    it("openRuns gives the open ones in start order", () => {
      expect(repo.openRuns()).toStrictEqual([
        summaryOf(early),
        summaryOf(late),
      ]);
    });

    it("ofOwnerTask gives the task's runs of every status in start order", () => {
      expect(repo.ofOwnerTask("t1")).toStrictEqual(
        [early, done, other].map(summaryOf),
      );
      expect(repo.ofOwnerTask("nope")).toEqual([]);
    });

    it.each<[string, Partial<RunFilter>, string[]]>([
      ["nothing", {}, ["other", "late", "done", "early"]],
      ["ownerAgent", { ownerAgent: "architect" }, ["other"]],
      ["ownerTask", { ownerTask: "t2" }, ["late"]],
      ["shapeId", { shapeId: "s2" }, ["other"]],
      ["status", { status: "open" }, ["late", "early"]],
      [
        "several at once",
        { ownerAgent: "builder", ownerTask: "t1", shapeId: "s1" },
        ["done", "early"],
      ],
      ["a limit", { limit: 2 }, ["other", "late"]],
      ["what comes before a run", { before: "late" }, ["done", "early"]],
      [
        "what comes before a run, in a task",
        { before: "other", ownerTask: "t1" },
        ["done", "early"],
      ],
    ])("list filters by %s, newest first", (_, filter, expected) => {
      expect(ids(repo.list({ limit: 10, ...filter }))).toEqual(expected);
    });

    it("list gives the runs of a shape with those adapted from it", () => {
      add(
        storedRun({
          id: "adapted",
          startedAt: at(5),
          made: "adapted",
          shape: { id: "s3", version: 1 },
          madeFrom: { id: "s2", version: 1 },
        }),
      );

      expect(ids(repo.list({ ofShape: "s2" }))).toEqual(["adapted", "other"]);
      expect(ids(repo.list({ ofShape: "s2", before: "adapted" }))).toEqual([
        "other",
      ]);
    });

    it("shapeUse counts runs, open ones and adapted ones apart", () => {
      add(
        storedRun({
          id: "adapted",
          startedAt: at(6),
          made: "adapted",
          shape: { id: "s3", version: 1 },
          madeFrom: { id: "s2", version: 1 },
        }),
      );

      expect(Object.fromEntries(repo.shapeUse())).toStrictEqual({
        s1: { runs: 3, open: 2, adapted: 0, lastStartedAt: at(3) },
        s2: { runs: 1, open: 0, adapted: 1, lastStartedAt: at(6) },
        s3: { runs: 1, open: 1, adapted: 0, lastStartedAt: at(6) },
      });
    });

    it("summary tells one run, and none for an unknown id", () => {
      expect(repo.summary("late")).toEqual(
        repo.list({}).find((r) => r.id === "late"),
      );
      expect(repo.summary("nope")).toBeNull();
    });

    it("return summaries without the state", () => {
      for (const found of [
        repo.list({ limit: 10 }),
        repo.openRuns(),
        repo.ofOwnerTask("t1"),
      ]) {
        for (const run of found) expect(run).not.toHaveProperty("state");
      }
    });
  });

  it("keeps keys such as __proto__ and constructor", () => {
    const graph: Graph = {
      ...line,
      parameters: [
        {
          name: "p",
          type: "json",
          description: "",
          required: false,
          default: odd(),
        },
      ],
    };
    const execution: Execution = {
      node: "a",
      number: 1,
      arrivedFrom: [],
      state: "running",
      outputs: odd(),
      items: [{ item: odd(), state: "running", runs: 1 }],
    };
    const state = {
      ...started,
      graph,
      parameters: { p: odd() },
      executions: [execution],
    };
    add(storedRun({ state }));
    repo.addAttempt(attempt({ outputs: odd() }));

    const found = read().state;
    expectOdd(found.parameters.p);
    expectOdd(found.executions[0]?.outputs);
    expectOdd(found.executions[0]?.items?.[0]?.item);
    expectOdd(found.graph.parameters?.[0]?.default);
    expectOdd(repo.attempts("r1")[0]?.outputs);
  });

  it("is not changed by what a caller does to what it returned", () => {
    add(storedRun());
    const stored = attempt({ by: { kind: "task", id: "k1" } });
    repo.addAttempt(stored);
    const spoil = (found: unknown, fields: object) =>
      Object.assign(found as object, fields);

    const run = read();
    spoil(run, { ownerTask: "x" });
    spoil(run.state.executions[0], { node: "x" });
    spoil(repo.list({ limit: 1 })[0], { status: "canceled" });
    spoil(repo.graphs("r1")[0]?.graph, { start: "x" });
    spoil((repo.attempts("r1")[0] as Attempt).by, { id: "x" });

    expect(repo.get("r1")).toStrictEqual(storedRun());
    expect(repo.graphs("r1")).toStrictEqual([graphRevision()]);
    expect(repo.attempts("r1")).toStrictEqual([stored]);
  });
});

describe("stateMayFollow", () => {
  it.each<[AttemptState, AttemptState, boolean]>([
    ["waiting", "running", true],
    ["waiting", "held", true],
    ["running", "held", true],
    ["running", "running", true],
    ["running", "ended", true],
    ["held", "waiting", true],
    ["running", "waiting", false],
    ["ended", "ended", false],
    ["ended", "running", false],
  ])("from %s to %s is %s", (from, to, may) => {
    expect(stateMayFollow(from, to)).toBe(may);
  });
});

describe("statusMayFollow", () => {
  it.each<[RunStatus, RunStatus, boolean]>([
    ["open", "open", true],
    ["open", "ended", true],
    ["open", "canceled", true],
    ["ended", "ended", true],
    ["ended", "open", false],
    ["ended", "canceled", false],
    ["canceled", "open", false],
    ["canceled", "ended", false],
  ])("from %s to %s is %s", (from, to, may) => {
    expect(statusMayFollow(from, to)).toBe(may);
  });
});
