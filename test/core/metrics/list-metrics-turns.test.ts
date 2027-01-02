import { describe, expect, it } from "vitest";
import type {
  Facts,
  FailFact,
  TurnFact,
} from "../../../src/core/metrics/domain/model/metrics-facts.ts";
import type { MetricsScope } from "../../../src/core/metrics/domain/model/metrics-scope.ts";
import type { MetricsReader } from "../../../src/core/metrics/ports/out/metrics.reader.ts";
import { ListMetricsTurnsQuery } from "../../../src/core/metrics/queries/list-metrics-turns/list-metrics-turns.query.ts";
import { ListMetricsTurnsUseCase } from "../../../src/core/metrics/queries/list-metrics-turns/list-metrics-turns.use-case.ts";

const SINCE = "2027-01-01T00:00:00.000Z";

type Read = {
  scope: MetricsScope;
  since: string | undefined;
  newest: { limit: number; thread?: string } | undefined;
};

class FakeMetricsReader implements MetricsReader {
  readonly calls: Read[] = [];
  private readonly facts: Facts;
  constructor(facts: Partial<Facts> = {}) {
    this.facts = { turns: [], fails: [], tasks: [], ...facts };
  }
  read(
    scope: MetricsScope,
    since?: string,
    newest?: { limit: number; thread?: string },
  ): Facts {
    this.calls.push({ scope, since, newest });
    return this.facts;
  }
}

const at = (time: string) => `2027-01-01T${time}:00.000Z`;

function aTurn(message: string, time: string): TurnFact {
  return {
    message,
    agent: "a",
    thread: "t1",
    at: at(time),
    attempts: 1,
    fallbacks: 0,
  };
}

function aFail(message: string, time: string): FailFact {
  return { message, agent: "a", thread: "t1", at: at(time), attempts: 3 };
}

function readOf(
  filter: ConstructorParameters<typeof ListMetricsTurnsQuery>[0],
) {
  const reader = new FakeMetricsReader();
  new ListMetricsTurnsUseCase(reader).execute(
    new ListMetricsTurnsQuery(filter),
  );
  return reader.calls;
}

describe("ListMetricsTurnsUseCase", () => {
  it("reads every scope, 50 newest, with no filter", () => {
    const [read, ...rest] = readOf({});
    expect(rest).toEqual([]);
    expect(read?.scope).toEqual({ kind: "all" });
    expect(read?.since).toBeUndefined();
    expect(read?.newest).toStrictEqual({ limit: 50 });
  });

  it("reads the agent's scope when an agent is given", () => {
    const [read] = readOf({ agent: "a", since: SINCE, limit: 5 });
    expect(read?.scope).toEqual({ kind: "agent", id: "a" });
    expect(read?.since).toBe(SINCE);
    expect(read?.newest).toStrictEqual({ limit: 5 });
  });

  it("reads the thread's scope when only a thread is given", () => {
    const [read] = readOf({ thread: "t1" });
    expect(read?.scope).toEqual({ kind: "thread", id: "t1" });
    expect(read?.newest).toStrictEqual({ limit: 50, thread: "t1" });
  });

  it("scopes by agent and still passes the thread when both are given", () => {
    const [read] = readOf({ agent: "a", thread: "t1" });
    expect(read?.scope).toEqual({ kind: "agent", id: "a" });
    expect(read?.newest).toStrictEqual({ limit: 50, thread: "t1" });
  });

  it("returns turns and dead messages mixed, newest first, at most limit", () => {
    const reader = new FakeMetricsReader({
      turns: [aTurn("old", "10:00"), aTurn("new", "12:00")],
      fails: [aFail("dead", "11:00")],
    });
    const { rows } = new ListMetricsTurnsUseCase(reader).execute(
      new ListMetricsTurnsQuery({ limit: 2 }),
    );
    expect(rows.map((r) => [r.message, r.failed])).toEqual([
      ["new", false],
      ["dead", true],
    ]);
  });
});
