// A `since` argument: an ISO date or date-time, or a number of days back.
import { describe, expect, it } from "vitest";
import { ScorecardsError } from "../../../src/features/evals/domain/errors/scorecards.error.ts";
import { parseSince } from "../../../src/features/evals/domain/model/since.ts";

const NOW = Date.parse("2026-12-19T10:00:00.000Z");

describe("parseSince", () => {
  it("refuses a number of days whose date is out of range as a bad request", () => {
    let thrown: unknown;
    try {
      parseSince("1000000000d", NOW);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ScorecardsError);
    expect(thrown).toMatchObject({
      code: "bad_request",
      message: expect.stringContaining("1000000000d"),
    });
  });
});
