// Weekly judging (ADR 0227): the week that is judged and how far its items are.
import { describe, expect, it } from "vitest";
import type { RealJudgeRow } from "../../../src/features/evals/domain/model/eval-result.ts";
import {
  type ItemPick,
  periodPicks,
  pickSample,
} from "../../../src/features/evals/domain/model/judge-sample.ts";
import {
  countWeek,
  lastFullWeek,
  nextWeekItem,
  storedStatus,
  WEEKLY_CAP_USD,
  type WeekItem,
  weekCapReached,
  weekItems,
} from "../../../src/features/evals/domain/model/judge-week.ts";
import type { SampleCandidate } from "../../../src/features/evals/domain/model/judged-item.ts";
import type { Profile } from "../../../src/features/evals/domain/model/profile.ts";

const SINCE = "2026-12-21T00:00:00.000Z";
const UNTIL = "2026-12-28T00:00:00.000Z";
const BEFORE = "2026-12-27T23:59:59.999Z";
const AFTER = "2026-12-28T09:00:00.000Z";

const candidate = (id: string, createdAt = SINCE): SampleCandidate => ({
  id,
  agent: "coder",
  team: null,
  createdAt,
  requestedBy: "human",
  result: "done",
  rated: true,
});

const pick = (id: string, rubric = "overall"): ItemPick => ({
  task: candidate(id),
  rubric,
  dim: `${rubric}-dim`,
});

const row = (over: Partial<Record<string, unknown>> = {}): RealJudgeRow =>
  ({
    taskId: "t_1",
    dimension: "overall-dim",
    grader: "judge:overall@abc",
    verdict: "unknown",
    reason: "judge task: refused",
    createdAt: AFTER,
    ...over,
  }) as RealJudgeRow;

const SHAS = new Map([["overall", "abc"]]);

const stateOf = (rows: RealJudgeRow[]) => {
  const [item] = weekItems([pick("t_1")], rows, SHAS, UNTIL);
  return { state: item?.state, tries: item?.tries };
};

const item = (id: string, state: WeekItem["state"], tries = 0): WeekItem => ({
  ...pick(id),
  state,
  tries,
});

describe("lastFullWeek", () => {
  const week = (now: string) => lastFullWeek(Date.parse(now));

  it("names the week that ended last, its bounds and the next judging", () => {
    expect(week("2026-12-30T12:00:00.000Z")).toEqual({
      week: "2026-12-21",
      since: SINCE,
      until: UNTIL,
      nextAt: "2027-01-04T00:00:00.000Z",
    });
  });

  it("judges the week just ended at exactly Monday 00:00 UTC", () => {
    expect(week(UNTIL)).toEqual({
      week: "2026-12-21",
      since: SINCE,
      until: UNTIL,
      nextAt: "2027-01-04T00:00:00.000Z",
    });
  });

  it("still judges the week before one millisecond before Monday", () => {
    expect(week(BEFORE)).toEqual({
      week: "2026-12-14",
      since: "2026-12-14T00:00:00.000Z",
      until: SINCE,
      nextAt: UNTIL,
    });
  });

  it("crosses a year boundary", () => {
    expect(week("2027-01-06T12:00:00.000Z")).toEqual({
      week: "2026-12-28",
      since: UNTIL,
      until: "2027-01-04T00:00:00.000Z",
      nextAt: "2027-01-11T00:00:00.000Z",
    });
  });
});

describe("the sample's upper bound", () => {
  const tasks = [
    candidate("t_since", SINCE),
    candidate("t_before", BEFORE),
    candidate("t_until", UNTIL),
    candidate("t_after", AFTER),
  ];
  const all = ["t_since", "t_before", "t_until", "t_after"];

  it("pickSample leaves out tasks created at or after until", () => {
    const sample = tasks.map((t) => ({ ...t, profileRubrics: ["overall"] }));
    const ids = (opts: { since: string; until?: string }) =>
      pickSample(sample, opts).map((p) => p.taskId);

    expect(ids({ since: SINCE })).toEqual(all);
    expect(ids({ since: SINCE, until: UNTIL })).toEqual([
      "t_since",
      "t_before",
    ]);
  });

  it("periodPicks leaves out tasks created at or after until", () => {
    const profile: Profile = {
      name: "coder",
      description: "codes",
      scorecard: [],
      dimensions: [],
      rubrics: ["overall"],
    };
    const profiles = new Map([["coder", profile]]);
    const ids = (until?: string) =>
      periodPicks(tasks, SINCE, profiles, new Set(), until).map(
        (p) => p.task.id,
      );

    expect(ids()).toEqual(all);
    expect(ids(UNTIL)).toEqual(["t_since", "t_before"]);
  });
});

describe("weekItems", () => {
  it("is done with a pass or fail row at the current sha, whenever it was made", () => {
    for (const verdict of ["pass", "fail"]) {
      for (const createdAt of [BEFORE, AFTER]) {
        expect(
          stateOf([row({ verdict, createdAt, reason: "because" })]),
        ).toEqual({ state: "done", tries: 0 });
      }
    }
  });

  it("is pending with no tries when it has no rows", () => {
    expect(stateOf([])).toEqual({ state: "pending", tries: 0 });
  });

  it("is pending with no tries on an unknown row from before the week ended", () => {
    expect(
      stateOf([
        row({ createdAt: BEFORE, reason: "judge task t_0 failed" }),
        row({ createdAt: BEFORE, reason: "item: no result" }),
      ]),
    ).toEqual({ state: "pending", tries: 0 });
  });

  it("counts failed judge tasks since the week ended as tries", () => {
    const refused = row({ createdAt: UNTIL, reason: "judge task: refused" });
    const failed = row({ reason: "judge task t_1 failed" });

    expect(stateOf([refused])).toEqual({ state: "pending", tries: 1 });
    expect(stateOf([refused, failed])).toEqual({ state: "pending", tries: 2 });
  });

  it("counts two rows of one failed judge task as one try", () => {
    // The weekly judging and a hand sample waited on the same task.
    const shared = row({ reason: "judge task t_1 failed" });

    expect(stateOf([shared, shared])).toEqual({ state: "pending", tries: 1 });
    // Never made judge tasks count each.
    expect(stateOf([row(), row()])).toEqual({ state: "pending", tries: 2 });
  });

  it("is failed after three failed judge tasks", () => {
    expect(stateOf([row(), row(), row()])).toEqual({
      state: "failed",
      tries: 3,
    });
  });

  it("is done on an unknown answer since the week ended", () => {
    for (const reason of ["cannot tell from the result", "item: no result"]) {
      expect(stateOf([row({ reason })]).state).toBe("done");
      expect(stateOf([row(), row(), row({ reason })]).state).toBe("done");
    }
  });

  it("ignores rows of another sha, rubric or task", () => {
    expect(
      stateOf([
        row({ grader: "judge:overall@old", verdict: "pass" }),
        row({ grader: "judge:overall@old" }),
        row({ grader: "judge:style@abc", verdict: "pass" }),
        row({ taskId: "t_2", verdict: "pass" }),
      ]),
    ).toEqual({ state: "pending", tries: 0 });
  });

  it("drops a pick whose rubric has no sha", () => {
    const items = weekItems(
      [pick("t_1", "gone"), pick("t_2")],
      [],
      SHAS,
      UNTIL,
    );
    expect(items.map((i) => i.task.id)).toEqual(["t_2"]);
  });

  it("keeps the order of the picks and their fields", () => {
    const picks = [pick("t_b"), pick("t_a")];
    expect(weekItems(picks, [], SHAS, UNTIL)).toEqual(
      picks.map((p) => ({ ...p, state: "pending", tries: 0 })),
    );
  });
});

describe("countWeek", () => {
  it("counts the items, the done and the failed", () => {
    expect(
      countWeek([
        item("a", "done"),
        item("b", "failed", 3),
        item("c", "pending"),
        item("d", "done"),
      ]),
    ).toEqual({ items: 4, done: 2, failed: 1 });
  });
});

describe("nextWeekItem", () => {
  it("takes the pending item with the fewest tries, ties in order", () => {
    const next = nextWeekItem([
      item("done", "done"),
      item("twice", "pending", 2),
      item("first", "pending", 1),
      item("second", "pending", 1),
    ]);
    expect(next?.task.id).toBe("first");
  });

  it("is null when no item is pending", () => {
    expect(
      nextWeekItem([item("a", "done"), item("b", "failed", 3)]),
    ).toBeNull();
  });
});

describe("weekCapReached", () => {
  it("is reached at the weekly cap and not below it", () => {
    expect(WEEKLY_CAP_USD).toBe(5);
    expect(weekCapReached(0)).toBe(false);
    expect(weekCapReached(4.97)).toBe(false);
    expect(weekCapReached(5)).toBe(true);
  });

  it("is reached by a float sum a hair below the cap", () => {
    const sum = Array<number>(50)
      .fill(0.1)
      .reduce((a, b) => a + b, 0);
    expect(sum).toBeLessThan(5);
    expect(weekCapReached(sum)).toBe(true);
  });
});

describe("storedStatus", () => {
  const nextAt = "2027-01-04T00:00:00.000Z";
  const stored = (done: number, failed: number) => ({
    week: "2026-12-21",
    finishedAt: AFTER,
    items: 4,
    done,
    failed,
  });

  it("is empty before the first finished week", () => {
    expect(storedStatus(null, nextAt)).toStrictEqual({
      week: null,
      items: 0,
      done: 0,
      failed: 0,
      finished: false,
      capped: false,
      nextAt,
    });
  });

  it("shows a stored week as finished, without its finish time", () => {
    expect(storedStatus(stored(3, 1), nextAt)).toStrictEqual({
      week: "2026-12-21",
      items: 4,
      done: 3,
      failed: 1,
      finished: true,
      capped: false,
      nextAt,
    });
  });

  it("is capped when the week ended with items not done or failed", () => {
    expect(storedStatus(stored(2, 1), nextAt).capped).toBe(true);
  });
});
