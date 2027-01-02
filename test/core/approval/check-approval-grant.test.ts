import { describe, expect, it } from "vitest";
import { CheckApprovalGrantQuery } from "../../../src/core/approval/queries/check-approval-grant/check-approval-grant.query.ts";
import { CheckApprovalGrantUseCase } from "../../../src/core/approval/queries/check-approval-grant/check-approval-grant.use-case.ts";
import type { ExternalCaller } from "../../../src/core/external-caller/domain/model/external-caller.ts";
import { FindExternalCallerUseCase } from "../../../src/core/external-caller/queries/find-external-caller/find-external-caller.use-case.ts";
import type { Caller } from "../../../src/core/shared/caller.ts";

const external = (name: string, canApprove: boolean): ExternalCaller => ({
  name,
  canApprove,
  trustsAnswers: false,
  createdAt: "2026-01-01T00:00:00.000Z",
});

function setup() {
  const records = new Map([
    ["yes", external("yes", true)],
    ["no", external("no", false)],
    // A record under the person's name must not make "human" granted.
    ["human", external("human", true)],
  ]);
  const useCase = new CheckApprovalGrantUseCase(
    new FindExternalCallerUseCase({
      get: (name) => records.get(name) ?? null,
    }),
  );
  const check = (caller: Caller) =>
    useCase.execute(new CheckApprovalGrantQuery(caller));
  return { records, check };
}

describe("CheckApprovalGrantUseCase", () => {
  it("is true for an external caller that may approve", () => {
    const { check } = setup();

    expect(check("external:yes")).toBe(true);
  });

  it.each(["external:no", "external:unknown", "human"] as const)(
    "is false for %s",
    (caller) => {
      const { check } = setup();

      expect(check(caller)).toBe(false);
    },
  );

  it("reads the record on each call", () => {
    const { records, check } = setup();
    check("external:yes");

    records.set("yes", external("yes", false));

    expect(check("external:yes")).toBe(false);
  });
});
