// Weekly judging (docs/plan/evals-labelling/weekly-judging.md): the server
// judges the last full ISO week by itself, one item a minute, over a real store
// and a fake judge. `Date` is faked, so the clock and the store's rows agree.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteStore } from "../../../src/adapters/sqlite/sqlite-store.ts";
import { labellingView } from "../../../src/features/evals/app/labelling.ts";
import { labellingLines } from "../../../src/features/evals/app/render.ts";
import {
  judgeSample,
  pickSample,
} from "../../../src/features/evals/app/sample.ts";
import {
  judgingStatus,
  WEEKLY_GAP_MS,
  WEEKLY_REQUESTER,
  WEEKLY_TRIES,
  weeklyJudging,
} from "../../../src/features/evals/app/weekly.ts";
import type { Profile } from "../../../src/features/evals/domain/profile.ts";

const WEEK = "2026-12-14"; // the Monday of the last full week
const WEDNESDAY = "2026-12-23T10:00:00.000Z"; // in the week after it
const IN_WEEK = "2026-12-15T10:00:00.000Z";
const NEXT_AT = "2026-12-28T00:00:00.000Z";
const FINAL = ["completed", "failed", "canceled"];

let root: string;
let store: SqliteStore;
/** The judged task's id of every judge task made, in order. */
let made: string[];
/** Judged tasks whose judge task fails. */
let broken: Set<string>;
let costUsd: number;
let sha: string;
/** While true, judge tasks stay open until `release`. */
let hold: boolean;
let held: (() => void)[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(WEDNESDAY));
  root = mkdtempSync(join(tmpdir(), "evals-weekly-"));
  store = new SqliteStore(join(root, "agents.db"));
  store.evals.setLabellingSettings({ enabled: true });
  made = [];
  broken = new Set();
  costUsd = 0.01;
  sha = "sha1";
  hold = false;
  held = [];
});
afterEach(() => {
  vi.useRealTimers();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const judgedOf = (input: string) => /result of (\w+)/.exec(input)?.[1] ?? "";

function deps(): Parameters<typeof weeklyJudging>[0] {
  let n = 0;
  const profile: Profile = {
    name: "writer",
    description: "writer",
    scorecard: ["success"],
    dimensions: [],
    rubrics: ["overall"],
  };
  return {
    store: store.evals,
    tasks: {
      create: async (req) => {
        const { id } = store.tasks.create({
          agent: req.target,
          requestedBy: req.requestedBy,
          input: req.input,
          ...(req.budgetUsd !== undefined && { budgetUsd: req.budgetUsd }),
        });
        store.tasks.setState(id, "working");
        made.push(judgedOf(req.input));
        return { id };
      },
      running: (target: string, input: string) =>
        store.tasks
          .list({ limit: 200 })
          .find(
            (t) =>
              t.agent === target &&
              t.input === input &&
              !FINAL.includes(t.state),
          )?.id ?? null,
      waitFinal: async (id) => {
        if (hold) await new Promise<void>((resolve) => held.push(resolve));
        let task = store.tasks.get(id);
        if (task && !FINAL.includes(task.state)) {
          store.tasks.addCost(id, costUsd);
          task = broken.has(judgedOf(task.input))
            ? store.tasks.setState(id, "failed", { error: "429" })
            : store.tasks.setState(id, "completed", {
                result: JSON.stringify({ reasoning: "ok", verdict: "pass" }),
              });
        }
        return {
          state: task?.state ?? "failed",
          costUsd: task?.costUsd ?? 0,
          result: task?.result ?? null,
        };
      },
      cancel: async () => {},
    },
    judge: {
      rubric: (name) => ({ name, description: name, text: `# ${name}`, sha }),
      model: () => "groq-oss",
      item: (taskId, name) => ({
        item: {
          taskId,
          agent: "writer",
          input: "do it",
          result: `result of ${taskId}`,
          trajectory: [],
          rubric: { name, sha, text: "" },
        },
      }),
    },
    clock: { now: () => Date.now() },
    ids: { shortId: () => `${Date.now()}_${made.length}_${n++}` },
    profile: (agent) => (agent === "writer" ? profile : null),
  };
}

/** A finished task of `writer`, created at `createdAt`. */
function seed(id: string, createdAt = IN_WEEK) {
  const back = Date.now();
  vi.setSystemTime(new Date(createdAt));
  store.tasks.create({
    id,
    agent: "writer",
    requestedBy: "human",
    input: "do it",
  });
  store.tasks.setState(id, "working");
  store.tasks.setState(id, "completed", { result: `result of ${id}` });
  vi.setSystemTime(back);
}

/** A judge row of an earlier sample. */
const row = (taskId: string, at: string, createdAt: string) =>
  store.evals.addResult({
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

const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const release = () => {
  hold = false;
  for (const r of held.splice(0)) r();
};

/** `times` ticks, a minute apart, of one loop or of a new one each time. */
async function ticks(times: number, loop = weeklyJudging(deps())) {
  for (let i = 0; i < times; i++) {
    later(WEEKLY_GAP_MS);
    await loop.tick();
  }
}

describe("pickSample with an end bound", () => {
  it("leaves out tasks created at or after until", () => {
    const task = (id: string, createdAt: string) => ({
      id,
      agent: "writer",
      createdAt,
      rated: true,
      profileRubrics: ["overall"],
    });
    const picked = pickSample(
      [
        task("in", "2026-12-20T23:59:59.999Z"),
        task("at", "2026-12-21T00:00:00.000Z"),
        task("after", "2026-12-22T00:00:00.000Z"),
      ],
      {
        since: "2026-12-14T00:00:00.000Z",
        until: "2026-12-21T00:00:00.000Z",
      },
    );
    expect(picked.map((p) => p.taskId)).toEqual(["in"]);
  });
});

describe("weeklyJudging", () => {
  it("judges a new week once, writes rows of no run and never reopens it", async () => {
    seed("a");
    seed("b");
    const added = vi.spyOn(store.evals, "addResult");
    const d = deps();
    const create = vi.spyOn(d.tasks, "create");
    await ticks(4, weeklyJudging(d));
    expect(made).toEqual(["a", "b"]);
    expect(create.mock.calls.map(([req]) => req.requestedBy)).toEqual([
      WEEKLY_REQUESTER,
      WEEKLY_REQUESTER,
    ]);
    expect(added.mock.calls.map(([r]) => r)).toMatchObject(
      ["a", "b"].map((taskId) => ({
        runId: null,
        caseId: "real",
        trial: 0,
        taskId,
        dimension: "overall",
        grader: "judge:overall@sha1",
        verdict: "pass",
      })),
    );
    expect(store.evals.judgeWeek(WEEK)).toMatchObject({
      week: WEEK,
      finishedAt: expect.any(String),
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
    expect(made.sort()).toEqual(["first", "last"]);
  });

  it("does nothing while automatic labelling is off", async () => {
    store.evals.setLabellingSettings({ enabled: false });
    seed("a");
    await ticks(3);
    expect(made).toEqual([]);
    expect(store.evals.judgeWeek(WEEK)).toBeNull();
    expect(judgingStatus(deps())).toEqual({
      week: null,
      items: 0,
      done: 0,
      failed: 0,
      finished: false,
      nextAt: NEXT_AT,
    });
  });

  it("starts nothing once switched off during a week, and goes on when switched on again", async () => {
    for (const id of ["a", "b", "c"]) seed(id);
    const loop = weeklyJudging(deps());
    await ticks(1, loop);
    store.evals.setLabellingSettings({ enabled: false });
    await ticks(3, loop);
    expect(made).toEqual(["a"]);
    expect(store.evals.judgeWeek(WEEK)).toBeNull();

    store.evals.setLabellingSettings({ enabled: true });
    await ticks(3, loop);
    expect(made).toEqual(["a", "b", "c"]);
    expect(store.evals.judgeWeek(WEEK)).toMatchObject({ items: 3, done: 3 });
  });

  it("judges one item at a time: a tick during a judging returns at once", async () => {
    seed("a");
    seed("b");
    const loop = weeklyJudging(deps());
    hold = true;
    const first = loop.tick();
    await flush();
    later(WEEKLY_GAP_MS);
    await loop.tick();
    expect(made).toEqual(["a"]);
    release();
    await first;
    expect(store.evals.realJudgeRows()).toHaveLength(1);
  });

  it("starts at most one item a minute", async () => {
    seed("a");
    seed("b");
    const loop = weeklyJudging(deps());
    await loop.tick();
    later(WEEKLY_GAP_MS - 1);
    await loop.tick();
    expect(made).toEqual(["a"]);
    later(1);
    await loop.tick();
    expect(made).toEqual(["a", "b"]);
    expect(WEEKLY_GAP_MS).toBe(60_000);
  });

  it("retries a failed item after the others and gives it up after 3 tries", async () => {
    for (const id of ["a", "b", "c"]) seed(id);
    broken.add("a");
    await ticks(8);
    expect(WEEKLY_TRIES).toBe(3);
    expect(made).toEqual(["a", "b", "c", "a", "a"]);
    expect(store.evals.judgeWeek(WEEK)).toMatchObject({
      items: 3,
      done: 2,
      failed: 1,
    });
  });

  it("goes on after a restart: same minute, same tries, no item judged again", async () => {
    seed("a");
    seed("b");
    broken.add("a");
    await weeklyJudging(deps()).tick();
    await weeklyJudging(deps()).tick();
    expect(made).toEqual(["a"]);
    for (let i = 0; i < 6; i++) await ticks(1);
    expect(made).toEqual(["a", "b", "a", "a"]);
    expect(store.evals.realJudgeRows()).toHaveLength(4);
    expect(store.evals.judgeWeek(WEEK)).toMatchObject({ done: 1, failed: 1 });
  });

  it("judges only the last full week when the server was down on Monday", async () => {
    vi.setSystemTime(new Date("2026-12-24T10:00:00.000Z")); // a Thursday
    seed("earlier", "2026-12-08T10:00:00.000Z");
    seed("last");
    await ticks(3);
    expect(made).toEqual(["last"]);
    expect(store.evals.judgeWeek(WEEK)).toMatchObject({ items: 1 });
    expect(store.evals.judgeWeek("2026-12-07")).toBeNull();
  });

  it("keeps the cap of one dollar for the week, across restarts", async () => {
    for (const id of ["a", "b", "c", "d", "e"]) seed(id);
    costUsd = 0.4;
    for (let i = 0; i < 6; i++) await ticks(1);
    expect(made).toEqual(["a", "b", "c"]);
  });

  it("judges the stale pairs from before the week's end after the week's items", async () => {
    const old = "2026-11-02T10:00:00.000Z";
    for (const id of ["stale", "current", "newer"]) seed(id, old);
    row("stale", "sha0", "2026-11-03T10:00:00.000Z");
    row("current", "sha1", "2026-11-03T10:00:00.000Z");
    row("newer", "sha0", "2026-12-22T10:00:00.000Z"); // after the week's end
    seed("a");
    seed("graded");
    row("graded", "sha1", "2026-12-16T10:00:00.000Z");
    seed("b", "2026-12-16T10:00:00.000Z");
    await ticks(6);
    expect(made).toEqual(["a", "b", "stale"]);
  });

  it("judges an item once when a hand sample starts while its judge task is open", async () => {
    seed("a");
    const d = deps();
    hold = true;
    const tick = weeklyJudging(d).tick();
    await flush();
    const hand = judgeSample(d, { since: "2026-12-14T00:00:00.000Z" });
    await flush();
    release();
    const [, report] = await Promise.all([tick, hand]);
    expect(made).toEqual(["a"]);
    expect(report).toMatchObject({ judged: 1, costUsd: 0 });
  });

  it("judges an item once when a tick comes while a hand sample's judge task is open", async () => {
    seed("a");
    const d = deps();
    hold = true;
    const hand = judgeSample(d, { since: "2026-12-14T00:00:00.000Z" });
    await flush();
    const tick = weeklyJudging(d).tick();
    await flush();
    release();
    await Promise.all([hand, tick]);
    expect(made).toEqual(["a"]);
  });
});

describe("judgingStatus", () => {
  it("counts the items, the done and the failed of the week and gives the next start", async () => {
    for (const id of ["a", "b", "c"]) seed(id);
    broken.add("a");
    const loop = weeklyJudging(deps());
    await ticks(2, loop);
    expect(judgingStatus(deps())).toEqual({
      week: WEEK,
      items: 3,
      done: 1,
      failed: 0,
      finished: false,
      nextAt: NEXT_AT,
    });

    await ticks(5, loop);
    const end = {
      week: WEEK,
      items: 3,
      done: 2,
      failed: 1,
      finished: true,
    };
    expect(judgingStatus(deps())).toEqual({ ...end, nextAt: NEXT_AT });

    // A week later with the switch off: the last stored week.
    store.evals.setLabellingSettings({ enabled: false });
    vi.setSystemTime(new Date("2026-12-30T10:00:00.000Z"));
    expect(judgingStatus(deps())).toEqual({
      ...end,
      nextAt: "2027-01-04T00:00:00.000Z",
    });
  });
});

describe("rubric reads", () => {
  it("reads each rubric once however many judge rows there are", async () => {
    for (const id of ["a", "b", "c"]) seed(id);
    // Two items judged, the week not finished.
    await ticks(2, weeklyJudging(deps()));
    const made = deps();
    const rubric = vi.fn(made.judge.rubric);
    judgingStatus({ ...made, judge: { ...made.judge, rubric } });
    expect(rubric).toHaveBeenCalledTimes(1);
  });
});

describe("the labelling view", () => {
  it("says which week is judged and how far it is", () => {
    seed("a");
    const view = labellingView({
      store: store.evals,
      clock: deps().clock,
      rubricSha: () => sha,
      heldOut: () => false,
      taskCost: () => null,
      labeller: () => false,
      judging: () => judgingStatus(deps()),
    });
    expect(view.judging).toMatchObject({ week: WEEK, items: 1, done: 0 });
    expect(labellingLines(view)[2]).toBe(
      `judging week ${WEEK}: 0 of 1 done, 0 failed; next starts ${NEXT_AT}`,
    );
  });
});

describe("openTask", () => {
  it("finds a task with this input only while it has not ended", () => {
    const { id } = store.tasks.create({
      agent: "eval-judge",
      requestedBy: WEEKLY_REQUESTER,
      input: "the item",
    });
    expect(store.evals.openTask("eval-judge", "the item")).toBe(id);
    expect(store.evals.openTask("eval-judge", "another item")).toBeNull();
    store.tasks.setState(id, "failed");
    expect(store.evals.openTask("eval-judge", "the item")).toBeNull();
  });
});
