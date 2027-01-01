import { describe, expect, it } from "vitest";
import { ListRulesQuery } from "../../../src/core/gate/queries/list-rules/list-rules.query.ts";
import { ListRulesUseCase } from "../../../src/core/gate/queries/list-rules/list-rules.use-case.ts";
import { FakeRuleReader } from "../fakes/fake-rule.reader.ts";

describe("ListRulesUseCase", () => {
  it("returns the rules version and its entities", () => {
    const rules = new FakeRuleReader();
    rules.all = [
      {
        id: "core",
        kind: "core",
        label: "Core",
        clauseCount: 2,
        files: [],
        clauses: [],
      },
    ];
    expect(new ListRulesUseCase(rules).execute(new ListRulesQuery())).toEqual({
      version: { hash: "v1", files: {} },
      entities: [{ id: "core", kind: "core", label: "Core", clauseCount: 2 }],
    });
  });
});
