import { describe, expect, it } from "vitest";
import { ListExternalCallersQuery } from "../../../src/core/external-caller/queries/list-external-callers/list-external-callers.query.ts";
import { ListExternalCallersUseCase } from "../../../src/core/external-caller/queries/list-external-callers/list-external-callers.use-case.ts";
import { InMemoryExternalCallerRepository } from "../fakes/in-memory-external-caller.repository.ts";

const external = (name: string) => ({
  name,
  createdAt: "2030-01-01T00:00:00.000Z",
  canApprove: false,
  trustsAnswers: false,
});

function setup() {
  const repo = new InMemoryExternalCallerRepository();
  const useCase = new ListExternalCallersUseCase(repo);
  const list = () => useCase.execute(new ListExternalCallersQuery());
  return { repo, list };
}

describe("ListExternalCallersUseCase", () => {
  it("lists the callers by name", () => {
    const { repo, list } = setup();
    repo.add(external("b"), "t1");
    repo.add(external("a"), "t2");

    expect(list()).toStrictEqual([external("a"), external("b")]);
  });

  it("is empty without callers", () => {
    const { list } = setup();

    expect(list()).toEqual([]);
  });
});
