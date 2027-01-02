import { describe, expect, it } from "vitest";
import type { Affected } from "../../../src/core/gate/domain/model/rule-entity.ts";
import { FindAffectedAgentsQuery } from "../../../src/core/gate/queries/find-affected-agents/find-affected-agents.query.ts";
import { FindAffectedAgentsUseCase } from "../../../src/core/gate/queries/find-affected-agents/find-affected-agents.use-case.ts";
import { aDecision } from "../fakes/a-decision.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { FakeDecisionReader } from "../fakes/fake-decision.reader.ts";
import { FakeRuleReader } from "../fakes/fake-rule.reader.ts";

const AFFECTED: Affected = {
  rule: "no_heldout/2",
  clause: null,
  text: "no_heldout(A, B).",
  agents: [
    { id: "boss", through: "core", changed7d: { allow: 9 } },
    { id: "worker", through: "team:dev", changed7d: {} },
  ],
};

const changed = (id: number, at: string) =>
  aDecision({
    id,
    at,
    agent: "worker",
    decision: "deny",
    rule: "team:dev:no_heldout",
    layer: "team",
  });

function setup(found: Affected | null) {
  const rules = new FakeRuleReader();
  rules.found = found;
  const clock = new FakeClock();
  clock.time = Date.parse("2026-01-10T00:00:00.000Z");
  const useCase = new FindAffectedAgentsUseCase(
    rules,
    new FakeDecisionReader([
      changed(1, "2026-01-02T23:59:59.999Z"),
      changed(2, "2026-01-03T00:00:00.000Z"),
    ]),
    clock,
  );
  const run = (target: { rule?: string; pred?: string }) =>
    useCase.execute(new FindAffectedAgentsQuery(target));
  return { run, rules };
}

describe("FindAffectedAgentsUseCase", () => {
  it("counts each agent's decisions the rule changed in the last seven days", () => {
    const s = setup(AFFECTED);
    expect(s.run({ rule: "no_heldout/2" })).toEqual({
      ...AFFECTED,
      agents: [
        { id: "boss", through: "core", changed7d: {} },
        { id: "worker", through: "team:dev", changed7d: { deny: 1 } },
      ],
    });
    expect(s.rules.affectedQueries).toEqual([{ rule: "no_heldout/2" }]);
  });

  it("returns the reader's answer unchanged for a predicate", () => {
    const s = setup(AFFECTED);
    expect(s.run({ pred: "no_heldout/2" })).toEqual(AFFECTED);
  });

  it("returns null when no clause is found", () => {
    expect(setup(null).run({ rule: "nope" })).toBeNull();
  });
});
