import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { ListAgentSpecsPort } from "../../../src/core/agent/ports/in/list-agent-specs.port.ts";
import { TooManyBucketsError } from "../../../src/core/metrics/domain/errors/too-many-buckets.error.ts";
import type {
  Facts,
  FailFact,
  TurnFact,
} from "../../../src/core/metrics/domain/model/metrics-facts.ts";
import type { MetricsScope } from "../../../src/core/metrics/domain/model/metrics-scope.ts";
import type { MetricsReader } from "../../../src/core/metrics/ports/out/metrics.reader.ts";
import { GetMetricsQuery } from "../../../src/core/metrics/queries/get-metrics/get-metrics.query.ts";
import { GetMetricsUseCase } from "../../../src/core/metrics/queries/get-metrics/get-metrics.use-case.ts";

const SINCE = "2027-01-01T00:00:00.000Z";
const HALF_HOUR = 30 * 60_000;

class FakeMetricsReader implements MetricsReader {
  readonly calls: { scope: MetricsScope; since: string | undefined }[] = [];
  private readonly facts: Facts;
  constructor(facts: Partial<Facts> = {}) {
    this.facts = { turns: [], fails: [], tasks: [], ...facts };
  }
  read(scope: MetricsScope, since?: string): Facts {
    this.calls.push({ scope, since });
    return this.facts;
  }
}

class FakeListAgentSpecs implements ListAgentSpecsPort {
  asked = 0;
  private readonly specs: AgentSpec[];
  constructor(specs: AgentSpec[] = []) {
    this.specs = specs;
  }
  execute(): AgentSpec[] {
    this.asked += 1;
    return this.specs;
  }
}

function aSpec(id: string, model?: string): AgentSpec {
  return {
    id,
    name: id,
    route: "provider",
    runner: "native",
    ...(model !== undefined && { model }),
    canMessage: [],
    bash: [],
    web: false,
    systemPrompt: "",
    featureContext: "",
    dir: `/agents/${id}`,
  };
}

function aTurn(agent: string, at: string, costUsd: number): TurnFact {
  return {
    message: `m-${agent}-${at}`,
    agent,
    thread: "t1",
    at,
    metrics: {
      inputTokens: 10,
      cachedTokens: 0,
      outputTokens: 5,
      durationMs: 100,
      costUsd,
    },
    attempts: 1,
    fallbacks: 0,
  };
}

function aFail(agent: string, at: string): FailFact {
  return { message: `f-${agent}`, agent, thread: "t1", at, attempts: 3 };
}

const at = (time: string) => `2027-01-01T${time}:00.000Z`;

function useCaseOver(
  reader: MetricsReader,
  specs: ListAgentSpecsPort = new FakeListAgentSpecs(),
  now: number = Date.parse(at("02:30")),
) {
  return new GetMetricsUseCase(reader, specs, { now: () => now });
}

describe("GetMetricsUseCase", () => {
  it("asks the reader for the query's scope and since", () => {
    const reader = new FakeMetricsReader();
    const scope: MetricsScope = { kind: "thread", id: "t1" };
    useCaseOver(reader).execute(
      new GetMetricsQuery({ by: "agent", scope, since: SINCE }),
    );
    expect(reader.calls).toEqual([{ scope, since: SINCE }]);
  });

  it("rolls the facts up into a summary and a row per agent", () => {
    const reader = new FakeMetricsReader({
      turns: [aTurn("a", at("00:10"), 0.25), aTurn("a", at("00:20"), 0.5)],
      fails: [aFail("b", at("00:30"))],
    });
    const result = useCaseOver(reader).execute(
      new GetMetricsQuery({ by: "agent", scope: { kind: "all" } }),
    );
    expect(result.summary).toMatchObject({
      turns: 3,
      failedTurns: 1,
      agents: 2,
      costUsd: 0.75,
    });
    expect(
      result.rows
        .map((r) => [r.key, r.turns, r.costUsd])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ["a", 2, 0.75],
      ["b", 1, 0],
    ]);
  });

  it("gives a row its agent's configured model as its last key", () => {
    const reader = new FakeMetricsReader({
      turns: [aTurn("a", at("00:10"), 0.25)],
    });
    const result = useCaseOver(
      reader,
      new FakeListAgentSpecs([aSpec("a", "big > small")]),
    ).execute(new GetMetricsQuery({ by: "agent", scope: { kind: "all" } }));
    const [row] = result.rows;
    expect(row?.configured).toBe("big > small");
    expect(Object.keys(row ?? {}).at(-1)).toBe("configured");
  });

  it("gives no configured model to an agent that has none", () => {
    const reader = new FakeMetricsReader({
      turns: [aTurn("a", at("00:10"), 0.25)],
    });
    const result = useCaseOver(
      reader,
      new FakeListAgentSpecs([aSpec("a")]),
    ).execute(new GetMetricsQuery({ by: "agent", scope: { kind: "all" } }));
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).not.toHaveProperty("configured");
  });

  it("never asks for the agent specs when rows are not by agent", () => {
    const specs = new FakeListAgentSpecs([aSpec("a", "big")]);
    const useCase = useCaseOver(
      new FakeMetricsReader({ turns: [aTurn("a", at("00:10"), 0.25)] }),
      specs,
    );
    for (const by of ["thread", "task", "model"] as const) {
      useCase.execute(new GetMetricsQuery({ by, scope: { kind: "all" } }));
    }
    expect(specs.asked).toBe(0);
  });

  it("runs the series from since to now with a bucket", () => {
    const reader = new FakeMetricsReader({
      turns: [aTurn("a", at("00:15"), 0.5)],
      fails: [aFail("b", at("01:20"))],
    });
    const result = useCaseOver(reader).execute(
      new GetMetricsQuery({
        by: "agent",
        scope: { kind: "all" },
        since: SINCE,
        bucket: "1h",
      }),
    );
    expect(result.series).toEqual([
      { at: at("00:00"), costUsd: 0.5, turns: 1, failed: 0 },
      { at: at("01:00"), costUsd: 0, turns: 1, failed: 1 },
      { at: at("02:00"), costUsd: 0, turns: 0, failed: 0 },
    ]);
  });

  it("throws TooManyBucketsError past 2000 buckets", () => {
    const useCase = useCaseOver(
      new FakeMetricsReader({ turns: [aTurn("a", at("00:15"), 0.5)] }),
      new FakeListAgentSpecs(),
      Date.parse(SINCE) + 2000 * HALF_HOUR,
    );
    const query = new GetMetricsQuery({
      by: "agent",
      scope: { kind: "all" },
      since: SINCE,
      bucket: "30m",
    });
    expect(() => useCase.execute(query)).toThrow(TooManyBucketsError);
    expect(() => useCase.execute(query)).toThrow(
      "2001 buckets of 30m is too many buckets (at most 2000); use a larger bucket or a shorter range",
    );
    expect(() => useCase.execute(query)).toThrow(
      expect.objectContaining({ kind: "invalid" }),
    );
  });
});
