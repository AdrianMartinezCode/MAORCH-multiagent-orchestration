// Telling the evals' own requesters from the other callers.
import { describe, expect, it } from "vitest";
import {
  EVAL_CALLER_PREFIX,
  isEvalCaller,
} from "../../../src/core/shared/caller.ts";

describe("isEvalCaller", () => {
  it("is true for a requester with the evals: prefix", () => {
    expect(EVAL_CALLER_PREFIX).toBe("evals:");
    expect(isEvalCaller("evals:judge")).toBe(true);
  });

  it("is false for any other requester", () => {
    for (const requester of ["human", "lead", "external:evals", "evals", ""]) {
      expect(isEvalCaller(requester)).toBe(false);
    }
  });
});
