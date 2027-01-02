import { describe, expect, it } from "vitest";
import type {
  JudgeWeek,
  WeekItem,
} from "../../../src/features/evals/domain/model/judge-week.ts";
import type { ListWeekItemsPort } from "../../../src/features/evals/ports/in/list-week-items.port.ts";
import { GetJudgingStatusQuery } from "../../../src/features/evals/queries/get-judging-status/get-judging-status.query.ts";
import { GetJudgingStatusUseCase } from "../../../src/features/evals/queries/get-judging-status/get-judging-status.use-case.ts";
import { FakeUseCase } from "./fakes.ts";
import { clock, FakeLabelJobs } from "./label-fakes.ts";

// `clock` is Monday 2026-03-02, so the last full week starts on 02-23.
const WEEK = "2026-02-23";
const NEXT_AT = "2026-03-09T00:00:00.000Z";

const aWeek = (over: Partial<JudgeWeek> = {}): JudgeWeek => ({
  week: WEEK,
  finishedAt: "2026-03-02T09:00:00.000Z",
  items: 3,
  done: 2,
  failed: 1,
  ...over,
});

function setup(stored: JudgeWeek[] = [], enabled = true) {
  const jobs = new FakeLabelJobs();
  jobs.current = { ...jobs.current, enabled };
  const items = new FakeUseCase<
    Parameters<ListWeekItemsPort["execute"]>[0],
    WeekItem[]
  >(() =>
    (["done", "failed", "pending", "done"] as const).map(
      (state) => ({ state }) as WeekItem,
    ),
  );
  const useCase = new GetJudgingStatusUseCase(
    jobs,
    {
      find: (week) => stored.find((w) => w.week === week) ?? null,
      latest: () => stored.at(-1) ?? null,
      add: () => {},
    },
    items,
    clock,
  );
  return { status: () => useCase.execute(new GetJudgingStatusQuery()), items };
}

describe("GetJudgingStatusUseCase", () => {
  it("gives the stored counts of the finished last week without reading its items", () => {
    const s = setup([aWeek()]);
    expect(s.status()).toEqual({
      week: WEEK,
      items: 3,
      done: 2,
      failed: 1,
      finished: true,
      capped: false,
      nextAt: NEXT_AT,
    });
    expect(s.items.asked).toEqual([]);
  });

  it("says a stored week with items not done ended at its cap", () => {
    const s = setup([aWeek({ done: 1, failed: 0 })]);
    expect(s.status()).toMatchObject({ finished: true, capped: true });
  });

  it("counts the items of a week not yet stored while labelling is on", () => {
    const s = setup([aWeek({ week: "2026-02-16" })]);
    expect(s.status()).toEqual({
      week: WEEK,
      items: 4,
      done: 2,
      failed: 1,
      finished: false,
      capped: false,
      nextAt: NEXT_AT,
    });
    expect(s.items.asked).toMatchObject([
      {
        since: "2026-02-23T00:00:00.000Z",
        until: "2026-03-02T00:00:00.000Z",
      },
    ]);
  });

  it("gives the latest stored week while labelling is off", () => {
    const s = setup([aWeek({ week: "2026-02-16" })], false);
    expect(s.status()).toMatchObject({
      week: "2026-02-16",
      finished: true,
      nextAt: NEXT_AT,
    });
    expect(s.items.asked).toEqual([]);
  });

  it("names no week while labelling is off and none is stored", () => {
    const s = setup([], false);
    expect(s.status()).toEqual({
      week: null,
      items: 0,
      done: 0,
      failed: 0,
      finished: false,
      capped: false,
      nextAt: NEXT_AT,
    });
  });
});
