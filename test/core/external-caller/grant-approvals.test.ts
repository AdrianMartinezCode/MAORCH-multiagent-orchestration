import { describe, expect, it } from "vitest";
import { AuthenticateExternalCallerCommand } from "../../../src/core/external-caller/commands/authenticate-external-caller/authenticate-external-caller.command.ts";
import { AuthenticateExternalCallerUseCase } from "../../../src/core/external-caller/commands/authenticate-external-caller/authenticate-external-caller.use-case.ts";
import { GrantApprovalsCommand } from "../../../src/core/external-caller/commands/grant-approvals/grant-approvals.command.ts";
import { GrantApprovalsUseCase } from "../../../src/core/external-caller/commands/grant-approvals/grant-approvals.use-case.ts";
import { ExternalCallerNotFoundError } from "../../../src/core/external-caller/domain/errors/external-caller-not-found.error.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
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
  const useCase = new GrantApprovalsUseCase(repo, new ImmediateUnitOfWork());
  const grant = (name: string, on: boolean) =>
    useCase.execute(new GrantApprovalsCommand(name, on));
  return { repo, grant };
}

describe("GrantApprovalsUseCase", () => {
  it("gives and takes back the grant", () => {
    const { repo, grant } = setup();

    grant("term", true);
    expect(repo.get("term")?.canApprove).toBe(true);
    grant("term", false);
    expect(repo.get("term")?.canApprove).toBe(false);
  });

  it("throws not found when there is no such caller", () => {
    const { repo, grant } = setup();

    expect(() => grant("nope", true)).toThrow(ExternalCallerNotFoundError);
    expect(new ExternalCallerNotFoundError("nope")).toMatchObject({
      message: "no external:nope",
      kind: "not_found",
    });
    expect(repo.get("nope")).toBeNull();
  });

  it("keeps the grant through a later authenticate", () => {
    const { repo, grant } = setup();
    const authenticate = new AuthenticateExternalCallerUseCase(
      repo,
      new ImmediateUnitOfWork(),
      new FakeClock(),
    );
    grant("term", true);

    const caller = authenticate.execute(
      new AuthenticateExternalCallerCommand("t1"),
    );

    expect(caller?.canApprove).toBe(true);
    expect(repo.get("term")?.canApprove).toBe(true);
  });
});
