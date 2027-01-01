import { expect, it } from "vitest";
import type { ExternalCaller } from "../../../src/core/external-caller/domain/model/external-caller.ts";
import type { ExternalCallerRepository } from "../../../src/core/external-caller/ports/out/external-caller.repository.ts";
import { FindExternalCallerUseCase } from "../../../src/core/external-caller/queries/find-external-caller/find-external-caller.use-case.ts";
import { CheckAnswerTrustQuery } from "../../../src/core/question/queries/check-answer-trust/check-answer-trust.query.ts";
import { CheckAnswerTrustUseCase } from "../../../src/core/question/queries/check-answer-trust/check-answer-trust.use-case.ts";
import type { Caller } from "../../../src/core/shared/caller.ts";

const external = (name: string, trustsAnswers: boolean): ExternalCaller => ({
  name,
  createdAt: "2026-01-01T00:00:00.000Z",
  canApprove: true,
  trustsAnswers,
});

function setup() {
  const stored = new Map<string, ExternalCaller>([
    ["term", external("term", true)],
    ["other", external("other", false)],
    ["worker", external("worker", true)],
  ]);
  const externals: Pick<ExternalCallerRepository, "get"> = {
    get: (name) => stored.get(name) ?? null,
  };
  const useCase = new CheckAnswerTrustUseCase(
    new FindExternalCallerUseCase(externals),
  );
  const trusts = (caller: Caller) =>
    useCase.execute(new CheckAnswerTrustQuery(caller));
  return { stored, trusts };
}

it.each([
  ["external:term", true],
  ["external:other", false],
  ["external:unknown", false],
  ["worker", false],
  ["human", false],
] as const)("says whether the human trusts %s: %s", (caller, expected) => {
  expect(setup().trusts(caller)).toBe(expected);
});

it("reads the store on every call, so revoking is immediate", () => {
  const s = setup();
  expect(s.trusts("external:term")).toBe(true);
  s.stored.set("term", external("term", false));
  expect(s.trusts("external:term")).toBe(false);
});
