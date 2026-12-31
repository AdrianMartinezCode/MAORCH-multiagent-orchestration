import { describe, expect, it } from "vitest";
import type { Entity } from "../../../src/core/gate/domain/model/rule-entity.ts";
import { FindRuleEntityQuery } from "../../../src/core/gate/queries/find-rule-entity/find-rule-entity.query.ts";
import { FindRuleEntityUseCase } from "../../../src/core/gate/queries/find-rule-entity/find-rule-entity.use-case.ts";
import { FakeRuleReader } from "../fakes/fake-rule.reader.ts";

const CORE: Entity = {
  id: "core",
  kind: "core",
  label: "Core",
  clauseCount: 0,
  files: [],
  clauses: [],
};

function useCase() {
  const rules = new FakeRuleReader();
  rules.all = [CORE];
  return new FindRuleEntityUseCase(rules);
}

describe("FindRuleEntityUseCase", () => {
  it("returns the entity of the id", () => {
    expect(useCase().execute(new FindRuleEntityQuery("core"))).toEqual(CORE);
  });

  it("returns null for an unknown id", () => {
    expect(useCase().execute(new FindRuleEntityQuery("nope"))).toBeNull();
  });
});
