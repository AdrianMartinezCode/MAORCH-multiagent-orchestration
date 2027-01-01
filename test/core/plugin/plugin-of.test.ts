import { describe, expect, it } from "vitest";
import { pluginOf } from "../../../src/core/plugin/domain/model/plugin-id.ts";

describe("pluginOf", () => {
  it("is the part before the first dot", () => {
    expect(pluginOf("audio.dev")).toBe("audio");
  });

  it("is undefined for an id with no dot", () => {
    expect(pluginOf("dev")).toBeUndefined();
  });

  it("is undefined for a leading dot", () => {
    expect(pluginOf(".dev")).toBeUndefined();
  });

  it("stops at the first of several dots", () => {
    expect(pluginOf("a.b.c")).toBe("a");
  });
});
