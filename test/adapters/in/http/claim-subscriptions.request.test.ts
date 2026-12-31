import { describe, expect, it } from "vitest";
import { ClaimSubscriptionsRequest } from "../../../../src/adapters/in/http/subscription/claim-subscriptions.request.ts";

const claimOf = (body: unknown) =>
  ClaimSubscriptionsRequest.parse(body).toCommand("external:term").claim;

describe("ClaimSubscriptionsRequest", () => {
  it("drops entries of the wrong shape and reads an unknown level as actionable", () => {
    expect(
      claimOf({
        session: "s1",
        subscribe: [
          null,
          "t_1",
          { target: 3 },
          { target: "t_1" },
          { target: "t_2", level: "all" },
          { target: "t_3", level: 7 },
        ],
        unsubscribe: [1, "t_4", null],
      }),
    ).toEqual({
      subscribe: [
        { target: "t_1", level: "actionable" },
        { target: "t_2", level: "all" },
        { target: "t_3", level: "actionable" },
      ],
      unsubscribe: ["t_4"],
    });
  });

  it("takes lists that are missing or not lists as empty", () => {
    const none = { subscribe: [], unsubscribe: [] };
    expect(claimOf({ session: "s1" })).toEqual(none);
    expect(
      claimOf({ session: "s1", subscribe: {}, unsubscribe: "t_1" }),
    ).toEqual(none);
  });

  it("refuses only a bad session", () => {
    for (const body of [null, [], {}, { session: 1 }, { session: "../x" }]) {
      expect(() => claimOf(body)).toThrow();
    }
  });
});
