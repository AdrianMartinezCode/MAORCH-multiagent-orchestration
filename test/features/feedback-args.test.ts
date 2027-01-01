import { expect, it } from "vitest";
import { str } from "../../src/features/feedback/adapters/in/mcp/feedback.args.ts";
import { InvalidFeedbackError } from "../../src/features/feedback/domain/errors/invalid-feedback.error.ts";

it("str refuses a blank or non-string argument as invalid feedback", () => {
  for (const value of [undefined, 5, "  "]) {
    expect(() => str(value, "taskId")).toThrow(InvalidFeedbackError);
    expect(() => str(value, "taskId")).toThrow(
      "'taskId' must be a non-empty string",
    );
  }
  expect(str(" t_1 ", "taskId")).toBe("t_1");
});
