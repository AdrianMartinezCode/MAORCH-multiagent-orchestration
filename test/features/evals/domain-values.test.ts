// The evals domain rules take values, not lookup functions.
import { describe, expect, it } from "vitest";
import type { RealJudgeRow } from "../../../src/features/evals/domain/model/eval-result.ts";
import {
  judgedPairs,
  periodPicks,
  stalePicks,
} from "../../../src/features/evals/domain/model/judge-sample.ts";
import type {
  JudgedItem,
  SampleCandidate,
} from "../../../src/features/evals/domain/model/judged-item.ts";
import { wrongEvidence } from "../../../src/features/evals/domain/model/label-evidence.ts";
import {
  queueItems,
  queueSummary,
} from "../../../src/features/evals/domain/model/label-queue.ts";
import {
  type ItemJob,
  labellable,
  labellingItems,
  withAttempts,
} from "../../../src/features/evals/domain/model/labelling-item.ts";
import type { Profile } from "../../../src/features/evals/domain/model/profile.ts";

const AT = "2027-01-01T00:00:00.000Z";

const judged = (taskId: string, agent = "builder"): JudgedItem => ({
  taskId,
  agent,
  rubric: "overall",
  rubricSha: "s2",
  judgeModel: "m",
  verdict: "fail",
  reason: null,
  at: AT,
});

const candidate = (id: string, agent = "builder"): SampleCandidate => ({
  id,
  agent,
  team: null,
  createdAt: AT,
  requestedBy: "human",
  result: "done",
  rated: true,
});

const row = (
  taskId: string,
  sha: string,
  verdict: RealJudgeRow["verdict"] = "pass",
  dimension = "quality",
): RealJudgeRow => ({
  taskId,
  dimension,
  grader: `judge:overall@${sha}`,
  verdict,
  reason: null,
  createdAt: "2026-12-01T00:00:00.000Z",
});

const job = (labelTaskId: string, rubricSha: string, attempt = 1): ItemJob => ({
  taskId: "t1",
  rubric: "overall",
  rubricSha,
  attempt,
  labelTaskId,
  state: "unsure",
  verdict: "unsure",
  rationale: null,
  evidence: [],
  error: null,
  createdAt: AT,
});

describe("queueItems", () => {
  it("takes each task's rating from the map, a missing id being null", () => {
    const items = queueItems(
      [judged("t1"), judged("t2")],
      new Map([["t2", "good"]]),
    );
    expect(items.map((i) => [i.taskId, i.feedback, i.disagrees])).toEqual([
      ["t2", "good", true],
      ["t1", null, false],
    ]);
  });
});

describe("queueSummary", () => {
  it("leaves out the tasks in the hidden set", () => {
    const queue = queueItems([judged("t1"), judged("t2")], new Map());
    const view = queueSummary(queue, { hidden: new Set(["t1"]) });
    expect(view.total).toBe(1);
    expect(view.oldest.map((i) => i.taskId)).toEqual(["t2"]);
  });
});

describe("wrongEvidence", () => {
  const steps = new Map([["t1", 2]]);
  const check = (taskId: string, step: number) =>
    wrongEvidence({ result: "ok" }, steps, [
      { kind: "step", taskId, step, quote: "ls" },
    ]);

  it("accepts a step the task has", () => {
    expect(check("t1", 1)).toBeNull();
  });

  it("rejects a step past the task's last", () => {
    expect(check("t1", 2)).toBe("task t1 has no step 2");
  });

  it("rejects a task absent from the map", () => {
    expect(check("t9", 0)).toBe(
      "task t9 is not the item's task or one under it",
    );
  });
});

describe("periodPicks", () => {
  const profile: Profile = {
    name: "builder",
    description: "d",
    scorecard: [],
    dimensions: [
      { name: "quality", grader: "judge", rubric: "overall", value: "rate" },
    ],
    rubrics: ["overall"],
  };

  it("picks by the agent's profile, leaving out labellers and agents with none", () => {
    const picks = periodPicks(
      [candidate("t1"), candidate("t2", "copy"), candidate("t3", "ops")],
      "2026-12-01",
      new Map([
        ["builder", profile],
        ["copy", profile],
      ]),
      new Set(["copy"]),
    );
    expect(picks.map((p) => [p.task.id, p.rubric, p.dim])).toEqual([
      ["t1", "overall", "quality"],
    ]);
  });
});

describe("judgedPairs", () => {
  it("groups the judged rows of judgeable candidates by task and rubric", () => {
    const rows = [
      row("t1", "s1"),
      { ...row("t1", "s1"), grader: "code:verified" },
      row("t2", "s1"),
      row("t1", "s2"),
      row("gone", "s1"),
    ];
    const pairs = judgedPairs(
      rows,
      [candidate("t1"), candidate("t2", "copy"), candidate("t3")],
      new Set(["copy"]),
    );
    expect(pairs).toEqual([
      { task: candidate("t1"), rubric: "overall", rows: [rows[0], rows[3]] },
    ]);
  });
});

describe("stalePicks", () => {
  const pairs = (...rows: RealJudgeRow[]) =>
    judgedPairs(rows, [candidate("t1")], new Set());
  const now = new Map([["overall", "s2"]]);

  it("picks a pair with no verdict at the current version, by its newest dimension", () => {
    const old = pairs(row("t1", "s0"), row("t1", "s1", "pass", "newest"));
    expect(stalePicks(old, now)).toEqual([
      { task: candidate("t1"), rubric: "overall", dim: "newest" },
    ]);
  });

  it("picks a pair whose newest current verdict is unknown", () => {
    const unknown = pairs(row("t1", "s2"), row("t1", "s2", "unknown"));
    expect(stalePicks(unknown, now)).toHaveLength(1);
  });

  it("does not pick a pair judged at the current version", () => {
    expect(stalePicks(pairs(row("t1", "s2")), now)).toEqual([]);
  });

  it("does not pick a rubric with no file", () => {
    expect(stalePicks(pairs(row("t1", "s1")), new Map())).toEqual([]);
  });
});

describe("labellable", () => {
  it("leaves out the judge and the agents in the labellers set", () => {
    const items = [
      judged("t1"),
      judged("t2", "eval-judge"),
      judged("t3", "copy"),
    ];
    expect(labellable(items, new Set(["copy"]))).toEqual([items[0]]);
  });
});

describe("withAttempts", () => {
  const attempts = (jobs: ItemJob[], by?: string) =>
    withAttempts({
      judged: [judged("t1"), judged("t1")],
      labels: by
        ? [{ taskId: "t1", rubric: "overall", verdict: "pass", by, at: AT }]
        : [],
      jobs,
      shas: new Map([["overall", "s2"]]),
    });

  it("gives each item once, with its attempts at the current version", () => {
    const items = attempts([job("l1", "s1"), job("l2", "s2")]);
    expect(items).toMatchObject([
      { taskId: "t1", rubric: "overall", attempts: [{ labelTaskId: "l2" }] },
    ]);
    expect(items[0]?.attempts).toHaveLength(1);
  });

  it("keeps the last version's attempts under a human label", () => {
    const items = attempts([job("l1", "s0"), job("l2", "s1")], "human");
    expect(items[0]?.attempts.map((j) => j.labelTaskId)).toEqual(["l2"]);
  });
});

describe("labellingItems", () => {
  const items = (shas: Map<string, string>, jobs: ItemJob[] = []) =>
    withAttempts({ judged: [judged("t1")], labels: [], jobs, shas });
  const NONE = {
    heldOut: new Set<string>(),
    feedback: new Map(),
    costs: new Map<string, number>(),
  };
  const current = new Map([["overall", "s2"]]);

  it("reads feedback by task and sums the attempts' costs", () => {
    const [item] = labellingItems(
      items(current, [job("l1", "s2", 1), job("l2", "s2", 2)]),
      {
        ...NONE,
        feedback: new Map([["t1", "bad"]]),
        costs: new Map([
          ["l1", 0.5],
          ["l2", 0.25],
        ]),
      },
    );
    expect(item).toMatchObject({
      state: "needs_human",
      reason: "unsure",
      rubricSha: "s2",
      labelTaskId: "l2",
      attempts: 2,
      feedback: "bad",
      costUsd: 0.75,
    });
  });

  it("gives null feedback and cost for ids the maps do not hold", () => {
    const [item] = labellingItems(items(current), NONE);
    expect(item).toMatchObject({
      state: "queued",
      feedback: null,
      costUsd: null,
    });
  });

  it("needs the human for a task in the heldOut set", () => {
    const [item] = labellingItems(items(current), {
      ...NONE,
      heldOut: new Set(["t1"]),
    });
    expect(item).toMatchObject({ state: "needs_human", reason: "held_out" });
  });

  it("fails an item whose rubric has no sha", () => {
    const [item] = labellingItems(items(new Map()), NONE);
    expect(item).toMatchObject({
      state: "failed",
      error: "no rubric",
      rubricSha: "",
    });
  });
});
