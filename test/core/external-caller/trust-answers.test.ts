import { describe, expect, it } from "vitest";
import { TrustAnswersCommand } from "../../../src/core/external-caller/commands/trust-answers/trust-answers.command.ts";
import { TrustAnswersUseCase } from "../../../src/core/external-caller/commands/trust-answers/trust-answers.use-case.ts";
import { ExternalCallerNotFoundError } from "../../../src/core/external-caller/domain/errors/external-caller-not-found.error.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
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
  const useCase = new TrustAnswersUseCase(repo, new ImmediateUnitOfWork());
  const trust = (name: string, on: boolean) =>
    useCase.execute(new TrustAnswersCommand(name, on));
  return { repo, trust };
}

describe("TrustAnswersUseCase", () => {
  it("gives and takes back the trust, leaving the grant alone", () => {
    const { repo, trust } = setup();

    trust("term", true);
    expect(repo.get("term")?.trustsAnswers).toBe(true);
    expect(repo.get("term")?.canApprove).toBe(false);
    trust("term", false);
    expect(repo.get("term")?.trustsAnswers).toBe(false);
  });

  it("throws not found when there is no such caller", () => {
    const { repo, trust } = setup();

    expect(() => trust("nope", true)).toThrow(ExternalCallerNotFoundError);
    expect(() => trust("nope", true)).toThrow("no external:nope");
    expect(repo.get("nope")).toBeNull();
  });
});
