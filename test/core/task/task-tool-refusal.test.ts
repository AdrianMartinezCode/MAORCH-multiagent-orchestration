import { describe, expect, it } from "vitest";
import { refusalAsError } from "../../../src/core/engine/task-tools/task-tools.ts";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";

describe("refusalAsError", () => {
  it("returns what the call returns", () => {
    expect(refusalAsError(() => "done")).toBe("done");
  });

  it("turns a domain error into the tool's error", () => {
    const result = refusalAsError(() => {
      throw new InvalidTaskError("no task t_1");
    });
    expect(result).toStrictEqual({ error: "no task t_1" });
  });

  it("lets any other error through", () => {
    const broken = new TypeError("broken");
    expect(() =>
      refusalAsError(() => {
        throw broken;
      }),
    ).toThrow(broken);
  });
});
