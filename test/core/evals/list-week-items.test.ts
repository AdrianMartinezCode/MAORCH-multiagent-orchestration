import { describe, expect, it } from "vitest";
import type { RealJudgeRow } from "../../../src/features/evals/domain/model/eval-result.ts";
import type { ItemPick } from "../../../src/features/evals/domain/model/judge-sample.ts";
import type { ListSamplePicksPort } from "../../../src/features/evals/ports/in/list-sample-picks.port.ts";
import { ListSamplePicksQuery } from "../../../src/features/evals/queries/list-sample-picks/list-sample-picks.query.ts";
import { ListWeekItemsQuery } from "../../../src/features/evals/queries/list-week-items/list-week-items.query.ts";
import { ListWeekItemsUseCase } from "../../../src/features/evals/queries/list-week-items/list-week-items.use-case.ts";
import { FakeUseCase } from "./fakes.ts";

const SINCE = "2026-12-14T00:00:00.000Z";
const UNTIL = "2026-12-21T00:00:00.000Z";

const pick = (id: string, rubric = "overall"): ItemPick => ({
  task: {
    id,
    agent: "worker",
    team: null,
    createdAt: SINCE,
    requestedBy: "boss",
    result: "done",
    rated: true,
  },
  rubric,
  dim: rubric,
});

function setup(
  picks: ItemPick[],
  rows: RealJudgeRow[] = [],
  shas = new Map<string, string>(),
) {
  const listPicks = new FakeUseCase<
    Parameters<ListSamplePicksPort["execute"]>[0],
    ReturnType<ListSamplePicksPort["execute"]>
  >(() => ({ picks, shas }));
  const read: string[] = [];
  const useCase = new ListWeekItemsUseCase(
    listPicks,
    { realRows: () => rows },
    {
      find: (name) => {
        read.push(name);
        return name === "gone"
          ? null
          : { name, description: name, text: "#", sha: "abc" };
      },
    },
  );
  const run = () => useCase.execute(new ListWeekItemsQuery(SINCE, UNTIL));
  return { run, listPicks, read };
}

describe("ListWeekItemsUseCase", () => {
  it("asks for the picks of the week and the stale pairs at its end", () => {
    const s = setup([]);
    s.run();
    expect(s.listPicks.asked).toEqual([
      new ListSamplePicksQuery(SINCE, undefined, true, true, UNTIL),
    ]);
  });

  it("says how far each pick is from its judge rows", () => {
    const s = setup(
      [pick("t_1"), pick("t_2")],
      [
        {
          taskId: "t_1",
          dimension: "overall",
          grader: "judge:overall@abc",
          verdict: "pass",
          reason: "ok",
          createdAt: UNTIL,
        },
      ],
    );
    expect(s.run()).toEqual([
      { ...pick("t_1"), state: "done", tries: 0 },
      { ...pick("t_2"), state: "pending", tries: 0 },
    ]);
  });

  it("reads each rubric at most once", () => {
    const s = setup(
      [pick("t_1"), pick("t_2"), pick("t_3", "style")],
      [],
      new Map([["style", "abc"]]),
    );
    expect(s.run()).toHaveLength(3);
    // The version of `style` came with the picks.
    expect(s.read).toEqual(["overall"]);
  });

  it("drops a pick whose rubric has no file", () => {
    const s = setup([pick("t_1", "gone"), pick("t_2")]);
    expect(s.run().map((i) => i.task.id)).toEqual(["t_2"]);
  });
});
