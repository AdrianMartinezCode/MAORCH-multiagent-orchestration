import { describe, expect, it } from "vitest";
import { readDecisionTraceCli } from "../../../src/adapters/in/cli/gate/read-decision-trace.cli.ts";
import { DecisionNotFoundError } from "../../../src/core/gate/domain/errors/decision-not-found.error.ts";
import type { FindDecisionPort } from "../../../src/core/gate/ports/in/find-decision.port.ts";
import { ReadDecisionTraceQuery } from "../../../src/core/gate/queries/read-decision-trace/read-decision-trace.query.ts";
import { ReadDecisionTraceUseCase } from "../../../src/core/gate/queries/read-decision-trace/read-decision-trace.use-case.ts";
import { aDecision, aTrace } from "../fakes/a-decision.ts";
import { FakeDecisionReader } from "../fakes/fake-decision.reader.ts";
import { FakeGateTraceRepository } from "../fakes/fake-gate-trace.repository.ts";
import { FakeTraceSettingsRepository } from "../fakes/fake-trace-settings.repository.ts";

function setup(stored = JSON.stringify(aTrace())) {
  const traces = new FakeGateTraceRepository();
  traces.traces.set(9, stored);
  const useCase = new ReadDecisionTraceUseCase(
    new FakeDecisionReader([
      aDecision({ id: 1, traceId: 9 }),
      aDecision({ id: 2, traceId: null }),
      aDecision({ id: 3, traceId: 4, agent: "worker" }),
    ]),
    traces,
    new FakeTraceSettingsRepository({
      default: "off",
      agents: { worker: "all" },
    }),
  );
  return (id: number) => useCase.execute(new ReadDecisionTraceQuery(id));
}

describe("ReadDecisionTraceUseCase", () => {
  it("returns the recorded trace with the decision's id", () => {
    expect(setup()(1)).toEqual({
      kind: "recorded",
      trace: { ...aTrace(), decisionId: 1 },
    });
  });

  it("says not recorded, with the default mode, for a decision without a trace", () => {
    expect(setup()(2)).toEqual({ kind: "not_recorded", mode: "off" });
  });

  it("says not recorded, with the agent's mode, for a pruned trace", () => {
    expect(setup()(3)).toEqual({ kind: "not_recorded", mode: "all" });
  });

  it("throws SyntaxError for a broken stored trace", () => {
    const read = setup("{not json");
    expect(() => read(1)).toThrow(SyntaxError);
  });

  it("throws for an unknown decision", () => {
    const read = setup();
    expect(() => read(99)).toThrow(DecisionNotFoundError);
  });
});

describe("readDecisionTraceCli", () => {
  it("throws DecisionNotFoundError for an unknown decision id", () => {
    const findDecision: FindDecisionPort = { execute: () => null };
    const readDecisionTrace = new ReadDecisionTraceUseCase(
      new FakeDecisionReader([]),
      new FakeGateTraceRepository(),
      new FakeTraceSettingsRepository({ default: "off", agents: {} }),
    );
    const run = () =>
      readDecisionTraceCli(
        { out: () => {}, findDecision, readDecisionTrace },
        ["9"],
        { json: false },
      );

    expect(run).toThrow(DecisionNotFoundError);
    expect(run).toThrow(/^no decision 9$/);
  });
});
