// "Inside" is by path segment: `..data` is a folder name, `..` leaves.
import { describe, expect, it } from "vitest";
import { BadWorkspaceError } from "../../../src/features/plugins/domain/errors/bad-workspace.error.ts";
import { workspacesIn } from "../../../src/features/plugins/domain/model/plugin.ts";

describe("workspacesIn", () => {
  const REPO = "/home/u/repo";

  it.each(["..", "../x", "a/../..", "/home/u/other", "/home/u/repo-x"])(
    "refuses '%s', outside the repo",
    (w) => {
      expect(() => workspacesIn(REPO, [w])).toThrow(BadWorkspaceError);
    },
  );

  it.each([
    [".", "/home/u/repo"],
    ["a", "/home/u/repo/a"],
    ["..data", "/home/u/repo/..data"],
    ["/home/u/repo/sub", "/home/u/repo/sub"],
  ])("accepts '%s' as %s", (w, resolved) => {
    expect(workspacesIn(REPO, [w])).toEqual([resolved]);
  });
});
