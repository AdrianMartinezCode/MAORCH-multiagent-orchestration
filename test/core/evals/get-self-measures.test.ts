import { describe, expect, it } from "vitest";
import type {
  LoadedPlugin,
  PluginLoad,
} from "../../../src/core/plugin/domain/model/plugin-manifest.ts";
import { corePluginRoot } from "../../../src/core/plugin/domain/model/plugin-root.ts";
import type { ListPluginsQuery } from "../../../src/core/plugin/queries/list-plugins/list-plugins.query.ts";
import type { EvalCase } from "../../../src/features/evals/domain/model/case.ts";
import type { Finding } from "../../../src/features/evals/domain/model/finding.ts";
import type { JudgedItem } from "../../../src/features/evals/domain/model/judged-item.ts";
import type { ResolvedLabel } from "../../../src/features/evals/domain/model/label.ts";
import type { Proposal } from "../../../src/features/evals/domain/model/proposal.ts";
import type { FindingRepository } from "../../../src/features/evals/ports/out/finding.repository.ts";
import { GetSelfMeasuresQuery } from "../../../src/features/evals/queries/get-self-measures/get-self-measures.query.ts";
import { GetSelfMeasuresUseCase } from "../../../src/features/evals/queries/get-self-measures/get-self-measures.use-case.ts";
import { aCase, FakeEvalRuns, FakeUseCase } from "./fakes.ts";

const SINCE = "2026-03-01T00:00:00.000Z";

const aProposal = (
  status: Proposal["status"],
  createdAt: string,
): Proposal => ({
  id: `p_${createdAt}`,
  target: "worker",
  findings: [],
  change: "c",
  evidence: [],
  status,
  taskId: null,
  beforeRun: null,
  afterRun: null,
  outcome: null,
  createdAt,
  updatedAt: createdAt,
});

const aFinding = (taskId: string): Finding => ({
  id: `f_${taskId}`,
  taskId,
  target: "worker",
  label: "l",
  note: null,
  by: "eval-lead",
  at: SINCE,
});

class CostedRuns extends FakeEvalRuns {
  readonly costsAsked: (string | undefined)[] = [];

  override costs(since?: string): { startedAt: string; costUsd: number }[] {
    this.costsAsked.push(since);
    return [{ startedAt: "2026-03-17T00:00:00.000Z", costUsd: 2 }];
  }
}

type Setup = {
  proposals?: Proposal[];
  findings?: Finding[];
  labels?: ResolvedLabel[];
  judged?: JudgedItem[];
  cases?: EvalCase[];
};

function setup(data: Setup = {}) {
  const plugin: LoadedPlugin = {
    manifest: {
      id: "p",
      name: "P",
      version: "1",
      description: "d",
      contributes: {},
      rules: [],
      workspaces: ["."],
    },
    root: corePluginRoot("/p/agents"),
    agentsDir: "/p/agents",
  };
  const runs = new CostedRuns();
  const findingsAsked: Parameters<FindingRepository["list"]>[0][] = [];
  const casesAsked: LoadedPlugin[][] = [];
  const useCase = new GetSelfMeasuresUseCase(
    { list: () => data.proposals ?? [] },
    {
      list: (filter) => {
        findingsAsked.push(filter);
        return data.findings ?? [];
      },
    },
    runs,
    { list: () => data.labels ?? [] },
    { items: () => data.judged ?? [] },
    {
      all: (plugins) => {
        casesAsked.push(plugins);
        return data.cases ?? [];
      },
    },
    new FakeUseCase<ListPluginsQuery, PluginLoad>(() => ({
      plugins: [plugin],
      errors: [],
    })),
  );
  const get = (since?: string) =>
    useCase.execute(new GetSelfMeasuresQuery(since));
  return { get, plugin, runs, findingsAsked, casesAsked };
}

describe("GetSelfMeasuresUseCase", () => {
  it("counts only the proposals, findings and run costs since the time", () => {
    const { get, runs, findingsAsked } = setup({
      proposals: [
        aProposal("confirmed", "2026-03-02T00:00:00.000Z"),
        aProposal("refuted", SINCE),
        aProposal("refuted", "2026-02-01T00:00:00.000Z"),
      ],
    });
    const measures = get(SINCE);
    expect(measures.proposals).toMatchObject({ confirmed: 1, refuted: 1 });
    expect(measures.spend).toEqual([{ week: "2026-W12", costUsd: 2 }]);
    expect(findingsAsked).toEqual([{ since: SINCE }]);
    expect(runs.costsAsked).toEqual([SINCE]);
  });

  it("counts everything recorded without a since", () => {
    const { get, runs, findingsAsked } = setup({
      proposals: [aProposal("refuted", "2020-01-01T00:00:00.000Z")],
    });
    expect(get().proposals.refuted).toBe(1);
    expect(findingsAsked).toEqual([{}]);
    expect(runs.costsAsked).toEqual([undefined]);
  });

  it("gives each judge's agreement with the labels", () => {
    const { get } = setup({
      labels: [
        {
          taskId: "t_1",
          rubric: "clarity",
          verdict: "pass",
          by: "human",
          split: "dev",
          at: SINCE,
        },
      ],
      judged: [
        {
          taskId: "t_1",
          agent: "worker",
          rubric: "clarity",
          rubricSha: "abc",
          judgeModel: "m",
          verdict: "pass",
          reason: null,
          at: SINCE,
        },
      ],
    });
    expect(get().judge).toEqual([
      {
        rubric: "clarity",
        rubricSha: "abc",
        judgeModel: "m",
        n: 1,
        kappa: null,
      },
    ]);
  });

  it("counts the findings that became a case of core or of a plugin", () => {
    const { get, plugin, casesAsked } = setup({
      findings: [aFinding("t_1"), aFinding("t_2")],
      cases: [aCase({ source: "t_1" }), aCase({ id: "c2" })],
    });
    expect(get().findings).toEqual({ total: 2, becameCases: 1 });
    expect(casesAsked).toEqual([[plugin]]);
  });
});
