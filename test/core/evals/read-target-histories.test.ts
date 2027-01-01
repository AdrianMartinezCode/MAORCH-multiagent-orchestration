import { describe, expect, it } from "vitest";
import type { AgentSpec } from "../../../src/core/agent/domain/model/agent-spec.ts";
import type { ListAgentSpecsQuery } from "../../../src/core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import { DomainError } from "../../../src/core/shared/domain.error.ts";
import type { ScorecardsRequest } from "../../../src/features/evals/domain/model/scorecard-targets.ts";
import { ReadTargetHistoriesQuery } from "../../../src/features/evals/queries/read-target-histories/read-target-histories.query.ts";
import { ReadTargetHistoriesUseCase } from "../../../src/features/evals/queries/read-target-histories/read-target-histories.use-case.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";
import { FakeUseCase } from "./fakes.ts";
import { aTeam, FakeTeams } from "./report-fakes.ts";
import { aMarker, FakeHistory } from "./scorecard-fakes.ts";

function setup() {
  const history = new FakeHistory();
  history.answered.set("/r/agents/worker", [aMarker("a1")]);
  const useCase = new ReadTargetHistoriesUseCase(
    new FakeUseCase<ListAgentSpecsQuery, AgentSpec[]>(() => [
      anAgentSpec(),
      anAgentSpec({ id: "boss", dir: "/r/agents/boss" }),
    ]),
    new FakeTeams([aTeam(), aTeam({ id: "art", dir: "/r/teams/art" })]),
    history,
  );
  const read = (request?: ScorecardsRequest) =>
    useCase.execute(new ReadTargetHistoriesQuery(request));
  return { history, read };
}

describe("ReadTargetHistoriesUseCase", () => {
  it("reads every agent's folder then every team's, sorted by id, in one call", async () => {
    const { history, read } = setup();
    expect(await read()).toBe(history.answered);
    expect(history.commitsOfAsked).toEqual([
      [
        ["/r/agents/boss", "/r/agents/worker", "/r/teams/art", "/r/teams/dev"],
        undefined,
      ],
    ]);
  });

  it("narrows to the named target and passes since", async () => {
    const { history, read } = setup();
    await read({ target: "team:dev", since: "2026-01-01T00:00:00.000Z" });
    expect(history.commitsOfAsked).toEqual([
      [["/r/teams/dev"], "2026-01-01T00:00:00.000Z"],
    ]);
  });

  it("rejects a bucket other than week without reading history", async () => {
    const { history, read } = setup();
    await expect(read({ bucket: "day" })).rejects.toThrow(
      "bucket must be week, got 'day'",
    );
    expect(history.commitsOfAsked).toEqual([]);
  });

  it("rejects an unknown target as not found without reading history", async () => {
    const { history, read } = setup();
    await expect(read({ target: "x" })).rejects.toMatchObject({
      name: "ScorecardsError",
      code: "not_found",
      message: "no agent or team 'x'",
    });
    expect(history.commitsOfAsked).toEqual([]);
  });

  it("refuses a bad bucket with a DomainError of kind invalid", async () => {
    const { read } = setup();
    const refused = read({ bucket: "day" });
    await expect(refused).rejects.toBeInstanceOf(DomainError);
    await expect(refused).rejects.toMatchObject({ kind: "invalid" });
  });

  it("refuses an unknown target with a DomainError of kind not_found", async () => {
    const { read } = setup();
    const refused = read({ target: "x" });
    await expect(refused).rejects.toBeInstanceOf(DomainError);
    await expect(refused).rejects.toMatchObject({ kind: "not_found" });
  });
});
