import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { Team } from "../../../src/core/agent/domain/model/team.ts";
import type { ListAgentSpecsQuery } from "../../../src/core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { AgentConfigError } from "../../../src/core/shared/agent-config.error.ts";
import type { EvalSpec } from "../../../src/features/evals/domain/model/eval-role.ts";
import type { Profile } from "../../../src/features/evals/domain/model/profile.ts";
import type { VersionMarker } from "../../../src/features/evals/domain/model/scorecard.ts";
import type { ScorecardsRequest } from "../../../src/features/evals/domain/model/scorecard-targets.ts";
import { GetScorecardsQuery } from "../../../src/features/evals/queries/get-scorecards/get-scorecards.query.ts";
import { GetScorecardsUseCase } from "../../../src/features/evals/queries/get-scorecards/get-scorecards.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeUseCase } from "./fakes.ts";
import { aTeam, FakeTeams } from "./report-fakes.ts";
import {
  aMarker,
  aProfile,
  FakeFacts,
  FakeHistory,
} from "./scorecard-fakes.ts";

const SINCE = "2026-01-01T00:00:00.000Z";
const WORKER = "/r/agents/worker";
const BOSS = "/r/agents/boss";
const DEV = "/r/teams/dev";

type Setup = {
  specs?: AgentSpec[];
  teams?: Team[];
  profiles?: Profile[];
  loadErrors?: AgentConfigError[];
  facts?: FakeFacts;
};

function setup({
  specs = [anAgentSpec(), anAgentSpec({ id: "boss", dir: BOSS })],
  teams = [aTeam()],
  profiles = [aProfile(), aProfile({ name: "team" })],
  loadErrors = [],
  facts = new FakeFacts(),
}: Setup = {}) {
  const history = new FakeHistory();
  const read = { labels: 0, judged: 0 };
  const useCase = new GetScorecardsUseCase(
    new FakeUseCase<ListAgentSpecsQuery, AgentSpec[]>(() => specs),
    new FakeTeams(teams),
    { load: () => ({ profiles, errors: loadErrors }) },
    history,
    facts,
    {
      list: () => {
        read.labels += 1;
        return [];
      },
    },
    {
      items: () => {
        read.judged += 1;
        return [];
      },
    },
  );
  const get = (
    request?: ScorecardsRequest,
    histories?: ReadonlyMap<string, VersionMarker[]> | "none",
  ) => useCase.execute(new GetScorecardsQuery(request, histories));
  return { facts, history, read, get };
}

describe("GetScorecardsUseCase", () => {
  it("answers a scorecard per agent then per team, each by its profile", () => {
    const strict: EvalSpec = { ...anAgentSpec(), evalProfile: "strict" };
    const { get } = setup({
      specs: [strict, anAgentSpec({ id: "boss", dir: BOSS })],
      profiles: [
        aProfile(),
        aProfile({ name: "strict" }),
        aProfile({ name: "team" }),
      ],
    });
    const view = get();
    expect(view).toMatchObject({ since: null, bucket: "week", errors: [] });
    expect(view.scorecards.map((c) => [c.target, c.profile])).toEqual([
      ["boss", "default"],
      ["worker", "strict"],
      ["team:dev", "team"],
    ]);
  });

  it("leaves out a target whose profile is missing and names it after the load errors", () => {
    const strict: EvalSpec = { ...anAgentSpec(), evalProfile: "strict" };
    const { get } = setup({
      specs: [strict],
      teams: [aTeam({ fields: { evalProfile: "crew" } })],
      loadErrors: [
        new AgentConfigError("/r/evals/profiles/bad.md", "name", "is wrong"),
      ],
    });
    const view = get();
    expect(view.scorecards).toEqual([]);
    expect(view.errors).toEqual([
      {
        file: "/r/evals/profiles/bad.md",
        field: "name",
        problem: "is wrong",
      },
      {
        file: `${WORKER}/agent.md`,
        field: "eval_profile",
        problem: 'no profile "strict" in evals/profiles',
      },
      {
        file: `${DEV}/team.md`,
        field: "eval_profile",
        problem: 'no profile "crew" in evals/profiles',
      },
    ]);
  });

  it("reads each target's facts since the time, with the eval task ids read once", () => {
    const { facts, read, get } = setup();
    expect(get({ since: SINCE }).since).toBe(SINCE);
    expect(facts.factsAsked).toEqual([
      [{ kind: "agent", id: "boss" }, SINCE, ["t_eval"]],
      [{ kind: "agent", id: "worker" }, SINCE, ["t_eval"]],
      [{ kind: "team", id: "dev" }, SINCE, ["t_eval"]],
    ]);
    expect(facts.idsRead).toBe(1);
    expect(read).toEqual({ labels: 1, judged: 1 });
  });

  it("gives judge tiles from the sampled grades to a profile with a judge dimension", () => {
    const judged = aProfile({
      name: "team",
      dimensions: [
        { name: "clarity", grader: "judge", rubric: "clarity", value: "rate" },
      ],
    });
    const { get } = setup({
      specs: [anAgentSpec()],
      profiles: [aProfile(), judged],
      facts: new FakeFacts(
        {},
        {
          "team:dev": [
            {
              taskId: "t_1",
              taskCreatedAt: "2026-03-17T10:00:00.000Z",
              dimension: "clarity",
              grader: "judge:clarity@abc",
              judgeModel: "m",
              verdict: "pass",
            },
          ],
        },
      ),
    });
    const [worker, team] = get().scorecards;
    expect(team?.total.judged?.clarity).toMatchObject({
      n: 1,
      pass: 1,
      rubric: "clarity",
      calibrated: false,
    });
    expect(worker?.total.judged).toBeUndefined();
  });

  it("takes versions from the given histories and reads a folder they lack", () => {
    const { history, get } = setup({ specs: [anAgentSpec()] });
    const view = get({ since: SINCE }, new Map([[WORKER, [aMarker("given")]]]));
    expect(view.scorecards.map((c) => c.versions)).toEqual([
      [aMarker("given")],
      [aMarker(DEV)],
    ]);
    expect(history.commitsAsked).toEqual([[DEV, SINCE]]);
  });

  it("gives no versions and reads no history when histories is none", () => {
    const { history, get } = setup();
    const view = get({}, "none");
    expect(view.scorecards.map((c) => c.versions)).toEqual([[], [], []]);
    expect(history.commitsAsked).toEqual([]);
  });

  it("reads the history of each target when no histories are given", () => {
    const { history, get } = setup();
    const view = get();
    expect(view.scorecards[0]?.versions).toEqual([aMarker(BOSS)]);
    expect(history.commitsAsked).toEqual([
      [BOSS, undefined],
      [WORKER, undefined],
      [DEV, undefined],
    ]);
  });

  it("throws for a bad bucket before any facts are read", () => {
    const { facts, get } = setup();
    expect(() => get({ bucket: "day" })).toThrow(
      "bucket must be week, got 'day'",
    );
    expect(facts.factsAsked).toEqual([]);
  });

  it("throws for an unknown target before any facts are read", () => {
    const { facts, get } = setup();
    expect(() => get({ target: "x" })).toThrow("no agent or team 'x'");
    expect(facts.factsAsked).toEqual([]);
  });
});
