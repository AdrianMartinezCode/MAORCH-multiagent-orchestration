import { describe, expect, it } from "vitest";
import { RemoveExternalCallerCommand } from "../../../src/core/external-caller/commands/remove-external-caller/remove-external-caller.command.ts";
import { RemoveExternalCallerUseCase } from "../../../src/core/external-caller/commands/remove-external-caller/remove-external-caller.use-case.ts";
import { InMemoryExternalCallerRepository } from "../fakes/in-memory-external-caller.repository.ts";

function setup() {
  const repo = new InMemoryExternalCallerRepository();
  repo.add(
    {
      name: "term",
      createdAt: "2030-01-01T00:00:00.000Z",
      canApprove: false,
      trustsAnswers: false,
    },
    "t1",
  );
  const useCase = new RemoveExternalCallerUseCase(repo);
  const remove = (name: string) =>
    useCase.execute(new RemoveExternalCallerCommand(name));
  return { repo, remove };
}

describe("RemoveExternalCallerUseCase", () => {
  it("removes the caller and its token", () => {
    const { repo, remove } = setup();

    expect(remove("term")).toBe(true);
    expect(repo.get("term")).toBeNull();
    expect(repo.byToken("t1")).toBeNull();
  });

  it("is false when there is no such caller", () => {
    const { repo, remove } = setup();

    expect(remove("nope")).toBe(false);
    expect(repo.list()).toHaveLength(1);
  });
});
