import { describe, expect, it } from "vitest";
import { FindDecisionQuery } from "../../../src/core/gate/queries/find-decision/find-decision.query.ts";
import { FindDecisionUseCase } from "../../../src/core/gate/queries/find-decision/find-decision.use-case.ts";
import { aDecision } from "../fakes/a-decision.ts";
import { FakeDecisionReader } from "../fakes/fake-decision.reader.ts";

const useCase = () =>
  new FindDecisionUseCase(new FakeDecisionReader([aDecision({ id: 7 })]));

describe("FindDecisionUseCase", () => {
  it("returns the decision of the id", () => {
    expect(useCase().execute(new FindDecisionQuery(7))).toEqual(
      aDecision({ id: 7 }),
    );
  });

  it("returns null for an unknown id", () => {
    expect(useCase().execute(new FindDecisionQuery(8))).toBeNull();
  });
});
