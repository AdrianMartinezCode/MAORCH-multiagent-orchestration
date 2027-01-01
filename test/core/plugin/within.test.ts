import { describe, expect, it } from "vitest";
import { within } from "../../../src/core/plugin/domain/model/plugin-code.ts";

describe("within", () => {
  it.each([
    ["/a", "/a", true],
    ["/a", "/a/b", true],
    ["/a", "/a/..b", true],
    ["/a", "/a/..b/c", true],
    ["/", "/a", true],
    ["/a/", "/a/b", true],
    ["/a", "/", false],
    ["/a", "/ab", false],
    ["/a", "/a/../b", false],
  ])("%s holds %s: %s", (dir, path, held) => {
    expect(within(dir, path)).toBe(held);
  });
});
