import { describe, expect, it } from "vitest";
import { FindExternalCallerQuery } from "../../../src/core/external-caller/queries/find-external-caller/find-external-caller.query.ts";
import { FindExternalCallerUseCase } from "../../../src/core/external-caller/queries/find-external-caller/find-external-caller.use-case.ts";
import { InMemoryExternalCallerRepository } from "../fakes/in-memory-external-caller.repository.ts";

const term = {
  name: "term",
  createdAt: "2030-01-01T00:00:00.000Z",
  canApprove: false,
  trustsAnswers: false,
};

function setup() {
  const repo = new InMemoryExternalCallerRepository();
  repo.add(term, "t1");
  const useCase = new FindExternalCallerUseCase(repo);
  const find = (name: string) =>
    useCase.execute(new FindExternalCallerQuery(name));
  return { find };
}

describe("FindExternalCallerUseCase", () => {
  it("finds a caller by name", () => {
    const { find } = setup();

    expect(find("term")).toStrictEqual(term);
  });

  it("is null when there is no such caller", () => {
    const { find } = setup();

    expect(find("nope")).toBeNull();
  });
});
