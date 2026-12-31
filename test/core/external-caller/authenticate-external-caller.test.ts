import { describe, expect, it } from "vitest";
import { AuthenticateExternalCallerCommand } from "../../../src/core/external-caller/commands/authenticate-external-caller/authenticate-external-caller.command.ts";
import { AuthenticateExternalCallerUseCase } from "../../../src/core/external-caller/commands/authenticate-external-caller/authenticate-external-caller.use-case.ts";
import type { ExternalCaller } from "../../../src/core/external-caller/domain/model/external-caller.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { InMemoryExternalCallerRepository } from "../fakes/in-memory-external-caller.repository.ts";

const term = {
  name: "term",
  createdAt: "2030-01-01T00:00:00.000Z",
  canApprove: true,
  trustsAnswers: true,
};

const T1 = "2030-01-02T00:00:00.000Z";
const T2 = "2030-01-03T00:00:00.000Z";

/** Throws on any read by token or name. */
class Unreadable extends InMemoryExternalCallerRepository {
  override byToken(): ExternalCaller | null {
    throw new Error("read");
  }
  override get(): ExternalCaller | null {
    throw new Error("read");
  }
  override list(): ExternalCaller[] {
    throw new Error("read");
  }
}

function setup(repo = new InMemoryExternalCallerRepository()) {
  repo.add(term, "t1");
  const clock = new FakeClock();
  clock.time = Date.parse(T1);
  const useCase = new AuthenticateExternalCallerUseCase(
    repo,
    new ImmediateUnitOfWork(),
    clock,
  );
  const authenticate = (token: string | undefined) =>
    useCase.execute(new AuthenticateExternalCallerCommand(token));
  return { repo, clock, authenticate };
}

describe("AuthenticateExternalCallerUseCase", () => {
  it("gives the caller seen now and saves it, grant and trust kept", () => {
    const { repo, authenticate } = setup();

    expect(authenticate("t1")).toStrictEqual({ ...term, lastSeenAt: T1 });
    expect(repo.get("term")).toStrictEqual({ ...term, lastSeenAt: T1 });
  });

  it("marks the caller again on every call", () => {
    const { repo, clock, authenticate } = setup();
    authenticate("t1");
    clock.time = Date.parse(T2);

    expect(authenticate("t1")?.lastSeenAt).toBe(T2);
    expect(repo.get("term")?.lastSeenAt).toBe(T2);
  });

  it("is null for an unknown token and marks nothing", () => {
    const { repo, authenticate } = setup();

    expect(authenticate("other")).toBeNull();
    expect(repo.get("term")).toStrictEqual(term);
  });

  it.each([undefined, ""])(
    "is null for the token %j without reading",
    (token) => {
      const { authenticate } = setup(new Unreadable());

      expect(authenticate(token)).toBeNull();
    },
  );
});
