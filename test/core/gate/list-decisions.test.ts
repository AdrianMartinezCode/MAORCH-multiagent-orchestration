import { describe, expect, it } from "vitest";
import { ListDecisionsQuery } from "../../../src/core/gate/queries/list-decisions/list-decisions.query.ts";
import { ListDecisionsUseCase } from "../../../src/core/gate/queries/list-decisions/list-decisions.use-case.ts";
import { aDecision } from "../fakes/a-decision.ts";
import { FakeDecisionReader } from "../fakes/fake-decision.reader.ts";

describe("ListDecisionsUseCase", () => {
  it("returns the filtered page and its cursor", () => {
    const useCase = new ListDecisionsUseCase(
      new FakeDecisionReader([
        aDecision({ id: 1 }),
        aDecision({ id: 2, agent: "worker" }),
        aDecision({ id: 3 }),
      ]),
    );
    const page = useCase.execute(
      new ListDecisionsQuery({ agent: "boss", limit: 1 }),
    );
    expect(page).toEqual({ rows: [aDecision({ id: 3 })], next: 3 });
  });
});
