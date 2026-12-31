import { describe, expect, it } from "vitest";
import { AddExternalCallerCommand } from "../../../src/core/external-caller/commands/add-external-caller/add-external-caller.command.ts";
import { AddExternalCallerUseCase } from "../../../src/core/external-caller/commands/add-external-caller/add-external-caller.use-case.ts";
import { ExternalCallerExistsError } from "../../../src/core/external-caller/domain/errors/external-caller-exists.error.ts";
import { InvalidExternalNameError } from "../../../src/core/external-caller/domain/errors/invalid-external-name.error.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryExternalCallerRepository } from "../fakes/in-memory-external-caller.repository.ts";
import { refusal } from "../fakes/refusal.ts";

function setup() {
  const repo = new InMemoryExternalCallerRepository();
  const clock = new FakeClock();
  clock.time = Date.parse("2030-01-01T00:00:00.000Z");
  let n = 0;
  const useCase = new AddExternalCallerUseCase(
    repo,
    { token: () => `t${++n}` },
    clock,
  );
  const add = (name: string, canApprove = false) =>
    useCase.execute(new AddExternalCallerCommand(name, canApprove));
  return { repo, add };
}

const term = {
  name: "term",
  createdAt: "2030-01-01T00:00:00.000Z",
  canApprove: false,
  trustsAnswers: false,
};

describe("AddExternalCallerUseCase", () => {
  it("returns the new caller and its token and stores both", () => {
    const { repo, add } = setup();

    expect(add("term")).toStrictEqual({ externalCaller: term, token: "t1" });
    expect(repo.byToken("t1")).toStrictEqual(term);
  });

  it("adds a caller that may approve", () => {
    const { repo, add } = setup();

    expect(add("term", true).externalCaller.canApprove).toBe(true);
    expect(repo.get("term")?.canApprove).toBe(true);
  });

  it("refuses a bad name and stores nothing", () => {
    const { repo, add } = setup();

    expect(refusal(() => add("A"))).toEqual([
      InvalidExternalNameError,
      "bad name 'A': lowercase letters, digits and -, up to 32",
    ]);
    expect(repo.list()).toEqual([]);
  });

  it("refuses a taken name and keeps the first caller", () => {
    const { repo, add } = setup();
    add("term");

    expect(refusal(() => add("term", true))).toEqual([
      ExternalCallerExistsError,
      "external:term exists; remove it first",
    ]);
    expect(repo.byToken("t1")).toStrictEqual(term);
    expect(repo.byToken("t2")).toBeNull();
  });
});
