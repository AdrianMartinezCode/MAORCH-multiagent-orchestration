import { describe, expect, it } from "vitest";
import { ExternalCallerExistsError } from "../../../src/core/external-caller/domain/errors/external-caller-exists.error.ts";
import { InvalidExternalNameError } from "../../../src/core/external-caller/domain/errors/invalid-external-name.error.ts";
import { ExternalCaller } from "../../../src/core/external-caller/domain/model/external-caller.ts";
import { refusal } from "../fakes/refusal.ts";

const at = "2030-01-01T00:00:00.000Z";
const term = {
  name: "term",
  createdAt: at,
  canApprove: false,
  trustsAnswers: false,
};

describe("ExternalCaller", () => {
  it("is created without grant, trust or lastSeenAt", () => {
    expect(ExternalCaller.create({ name: "term", at })).toStrictEqual(term);
  });

  it("is created with the grant when asked", () => {
    expect(
      ExternalCaller.create({ name: "term", at, canApprove: true }),
    ).toStrictEqual({ ...term, canApprove: true });
  });

  it.each(["a", "0-b-", "a".repeat(32)])("takes the name %j", (name) => {
    expect(ExternalCaller.create({ name, at }).name).toBe(name);
  });

  it.each(["", "-a", "A", "a b", "a".repeat(33)])(
    "refuses the name %j",
    (name) => {
      expect(refusal(() => ExternalCaller.create({ name, at }))).toEqual([
        InvalidExternalNameError,
        `bad name '${name}': lowercase letters, digits and -, up to 32`,
      ]);
    },
  );

  it("has errors of the kinds invalid and conflict", () => {
    expect(new InvalidExternalNameError("A").kind).toBe("invalid");
    expect(new ExternalCallerExistsError("term").kind).toBe("conflict");
  });

  it("changes the grant on a new value", () => {
    const before = { ...term };

    const granted = ExternalCaller.withGrant(before, true);

    expect(granted).toStrictEqual({ ...term, canApprove: true });
    expect(before).toStrictEqual(term);
    expect(ExternalCaller.withGrant(granted, false)).toStrictEqual(term);
  });

  it("changes the trust on a new value", () => {
    const before = { ...term };

    const trusted = ExternalCaller.withTrust(before, true);

    expect(trusted).toStrictEqual({ ...term, trustsAnswers: true });
    expect(before).toStrictEqual(term);
    expect(ExternalCaller.withTrust(trusted, false)).toStrictEqual(term);
  });

  it("is seen on a new value", () => {
    const before = { ...term };

    const seen = ExternalCaller.seen(before, "2030-01-02T00:00:00.000Z");

    expect(seen).toStrictEqual({
      ...term,
      lastSeenAt: "2030-01-02T00:00:00.000Z",
    });
    expect(before).toStrictEqual(term);
  });
});
