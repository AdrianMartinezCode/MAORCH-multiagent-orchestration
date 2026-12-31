import { describe, expect, it } from "vitest";
import { externalName } from "../../../src/core/shared/external-name.ts";

describe("externalName", () => {
  it("names an outside session", () => {
    expect(externalName("external:desktop")).toBe("desktop");
  });

  it("is null for the human and for an agent", () => {
    expect(externalName("human")).toBeNull();
    expect(externalName("worker")).toBeNull();
  });
});
