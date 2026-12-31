import { describe, expect, it } from "vitest";
import { DecisionNotFoundError } from "../../../src/core/gate/domain/errors/decision-not-found.error.ts";
import { DecisionWithoutActionError } from "../../../src/core/gate/domain/errors/decision-without-action.error.ts";
import type { DecisionRecord } from "../../../src/core/gate/domain/model/decision-record.ts";
import { ReevaluateDecisionQuery } from "../../../src/core/gate/queries/reevaluate-decision/reevaluate-decision.query.ts";
import { ReevaluateDecisionUseCase } from "../../../src/core/gate/queries/reevaluate-decision/reevaluate-decision.use-case.ts";
import { aDecision, aTrace } from "../fakes/a-decision.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeDecisionReader } from "../fakes/fake-decision.reader.ts";
import { FakeExplainedActionPolicy } from "../fakes/fake-explained-action.policy.ts";
import { FakeRuleReader } from "../fakes/fake-rule.reader.ts";

function setup(row: Partial<DecisionRecord> = {}) {
  const policy = new FakeExplainedActionPolicy();
  const rules = new FakeRuleReader();
  rules.current = {
    hash: "v2",
    files: { "b.pl": "new", "same.pl": "s", "a.pl": "added" },
  };
  const clock = new FakeClock();
  clock.time = Date.parse("2026-02-01T00:00:00.000Z");
  const useCase = new ReevaluateDecisionUseCase(
    new FakeDecisionReader([aDecision({ id: 5, facts: ["tainted"], ...row })], {
      v1: { "c.pl": "gone", "b.pl": "old", "same.pl": "s" },
    }),
    policy,
    rules,
    clock,
  );
  const run = (id = 5) => useCase.execute(new ReevaluateDecisionQuery(id));
  return { run, policy, rules };
}

describe("ReevaluateDecisionUseCase", () => {
  it("explains the stored action with its stored facts", () => {
    const s = setup();
    s.run();
    expect(s.policy.requests).toEqual([
      { agent: "boss", action: "send_message(worker)", facts: ["tainted"] },
    ]);
  });

  it("returns the explanation with the decision's id and what changed", () => {
    expect(setup().run()).toEqual({
      decision: "allow",
      rule: "can_message/2",
      trace: { ...aTrace(), decisionId: 5 },
      reEvaluation: {
        at: "2026-02-01T00:00:00.000Z",
        rulesVersion: "v2",
        originalRulesVersion: "v1",
        changedFiles: ["a.pl", "b.pl", "c.pl"],
        storedFacts: ["tainted"],
        sameResult: true,
      },
    });
  });

  it.each([
    ["decision", { decision: "deny" }],
    ["rule", { rule: "other/1" }],
  ] as const)("is not the same result when the %s differs", (_name, row) => {
    expect(setup(row).run().reEvaluation?.sameResult).toBe(false);
  });

  it.each([
    ["a decision without a rules version", null],
    ["a rules version that was not kept", "v0"],
  ])("lists no changed files for %s", (_name, rulesVersion) => {
    expect(setup({ rulesVersion }).run().reEvaluation).toMatchObject({
      originalRulesVersion: rulesVersion,
      changedFiles: [],
    });
  });

  it("throws for an unknown decision and evaluates nothing", () => {
    const s = setup();
    expect(() => s.run(99)).toThrow(DecisionNotFoundError);
    expect(s.policy.requests).toEqual([]);
    expect(s.rules.versionReads).toBe(0);
  });

  it("refuses a decision without an action term and evaluates nothing", () => {
    const s = setup({ term: null });
    expect(() => s.run()).toThrow(DecisionWithoutActionError);
    expect(() => s.run()).toThrow("the decision stored no action term");
    expect(s.policy.requests).toEqual([]);
    expect(s.rules.versionReads).toBe(0);
  });
});
