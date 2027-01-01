import { describe, expect, it } from "vitest";
import type { TargetOwner } from "../../../src/features/evals/domain/model/proposal.ts";
import type { FindTargetQuery } from "../../../src/features/evals/queries/find-target/find-target.query.ts";
import { SampleSignalTasksQuery } from "../../../src/features/evals/queries/sample-signal-tasks/sample-signal-tasks.query.ts";
import { SampleSignalTasksUseCase } from "../../../src/features/evals/queries/sample-signal-tasks/sample-signal-tasks.use-case.ts";
import { FakeUseCase } from "./fakes.ts";
import { aFact, FakeFacts } from "./scorecard-fakes.ts";

const SINCE = "2026-03-01T00:00:00.000Z";

const failed = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    aFact({ id: `t_${i}`, state: "failed" }),
  );

function setup(owner: TargetOwner | null, target = "worker") {
  const find = new FakeUseCase<FindTargetQuery, TargetOwner | null>(
    () => owner,
  );
  const facts = new FakeFacts({ [target]: failed(12) });
  const useCase = new SampleSignalTasksUseCase(find, facts);
  const sample = (since?: string, n?: number) =>
    useCase.execute(new SampleSignalTasksQuery(target, since, n));
  return { find, facts, sample };
}

describe("SampleSignalTasksUseCase", () => {
  it("answers null for an unknown target and reads no facts", () => {
    const { facts, sample } = setup(null);
    expect(sample()).toBeNull();
    expect(facts.factsAsked).toEqual([]);
  });

  it("picks 10 tasks of an agent's facts since the time", () => {
    const { find, facts, sample } = setup({ target: "worker", lead: "boss" });
    const view = sample(SINCE);
    expect(find.asked).toEqual([{ target: "worker" }]);
    expect(facts.factsAsked).toEqual([
      [{ kind: "agent", id: "worker" }, SINCE],
    ]);
    expect(view?.tasks).toHaveLength(8);
    expect(view).toMatchObject({ considered: 12, withSignal: 12 });
  });

  it("reads a team's facts and picks by the asked number", () => {
    const { facts, sample } = setup(
      { target: "team:dev", lead: "boss" },
      "team:dev",
    );
    const view = sample(undefined, 3);
    expect(facts.factsAsked).toEqual([
      [{ kind: "team", id: "dev" }, undefined],
    ]);
    expect(view?.tasks).toHaveLength(2);
  });
});
