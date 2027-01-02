import { describe, expect, it } from "vitest";
import type { RealJudgeRow } from "../../../src/features/evals/domain/model/eval-result.ts";
import type { SampleCandidate } from "../../../src/features/evals/domain/model/judged-item.ts";
import { ListSamplePicksQuery } from "../../../src/features/evals/queries/list-sample-picks/list-sample-picks.query.ts";
import { ListSamplePicksUseCase } from "../../../src/features/evals/queries/list-sample-picks/list-sample-picks.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

const SINCE = "2026-12-14T00:00:00.000Z";
const UNTIL = "2026-12-21T00:00:00.000Z";

const candidate = (
  id: string,
  createdAt = SINCE,
  agent = "worker",
): SampleCandidate => ({
  id,
  agent,
  team: null,
  createdAt,
  requestedBy: "boss",
  result: "done",
  rated: true,
});

const row = (taskId: string, sha: string, createdAt = SINCE): RealJudgeRow => ({
  taskId,
  dimension: "old",
  grader: `judge:clarity@${sha}`,
  verdict: "pass",
  reason: null,
  createdAt,
});

function setup(candidates: SampleCandidate[], rows: RealJudgeRow[] = []) {
  const targets: (string | undefined)[] = [];
  const useCase = new ListSamplePicksUseCase(
    {
      candidates: (since, target) => {
        targets.push(target);
        return candidates.filter((c) => c.createdAt >= since);
      },
      realRows: () => rows,
    },
    {
      find: (name) => ({ name, description: name, text: "#", sha: "abc" }),
    },
    {
      all: () => [
        {
          // The profile of an agent that names none.
          name: "default",
          description: "d",
          scorecard: [],
          dimensions: [
            {
              name: "clear",
              grader: "judge",
              rubric: "clarity",
              value: "rate",
            },
          ],
          rubrics: ["clarity"],
        },
      ],
    },
    {
      execute: ({ id }) =>
        Object.assign(anAgentSpec({ id }), { labelsEvals: id === "labeller" }),
    },
  );
  const run = (
    period: boolean,
    stale: boolean,
    until?: string,
    target?: string,
  ) =>
    useCase.execute(
      new ListSamplePicksQuery(SINCE, target, period, stale, until),
    );
  const picked = (...args: Parameters<typeof run>) =>
    run(...args).picks.map((p) => [p.task.id, p.dim]);
  return { run, picked, targets };
}

const OLD = "2026-11-02T00:00:00.000Z";

describe("ListSamplePicksUseCase", () => {
  it("gives the period's picks and then the stale pairs, each once", () => {
    const s = setup(
      [candidate("t_old", OLD), candidate("t_new")],
      [row("t_old", "old"), row("t_new", "old")],
    );
    expect(s.picked(true, true)).toEqual([
      ["t_new", "clear"],
      ["t_old", "old"],
    ]);
  });

  it("gives the period alone or the stale pairs alone when asked", () => {
    const s = setup(
      [candidate("t_old", OLD), candidate("t_new")],
      [row("t_old", "old")],
    );
    expect(s.picked(true, false)).toEqual([["t_new", "clear"]]);
    expect(s.picked(false, true)).toEqual([["t_old", "old"]]);
  });

  it("gives the current version of the stale pairs' rubrics", () => {
    const s = setup([candidate("t_old", OLD)], [row("t_old", "old")]);
    expect(s.run(false, true).shas).toEqual(new Map([["clarity", "abc"]]));
  });

  it("reads the candidates of the target asked for", () => {
    const s = setup([candidate("t_new")]);
    s.run(true, true, undefined, "worker");
    expect(new Set(s.targets)).toEqual(new Set(["worker"]));
  });

  it("takes only tasks created before until", () => {
    const s = setup(
      [candidate("t_in", "2026-12-20T23:59:59.999Z"), candidate("t_at", UNTIL)],
      [row("t_at", "old")],
    );
    expect(s.picked(true, true, UNTIL)).toEqual([["t_in", "clear"]]);
  });

  it("counts only rows created before until for staleness", () => {
    const s = setup(
      [candidate("t_late", OLD), candidate("t_fixed", OLD)],
      [
        // Judged only after the end: not a pair yet.
        row("t_late", "old", UNTIL),
        // Brought up to date only after the end: still stale at it.
        row("t_fixed", "old", OLD),
        row("t_fixed", "abc", UNTIL),
      ],
    );
    expect(s.picked(false, true, UNTIL)).toEqual([["t_fixed", "old"]]);
  });

  it("leaves out the tasks of an agent that labels judged items", () => {
    const s = setup([candidate("t_1", SINCE, "labeller")], [row("t_1", "old")]);
    expect(s.picked(true, true)).toEqual([]);
  });
});
