import { describe, expect, it } from "vitest";
import {
  externalName,
  isExternal,
} from "../../../src/core/shared/external-name.ts";

describe("externalName", () => {
  it("names an outside session", () => {
    expect(externalName("external:desktop")).toBe("desktop");
  });

  it("is null for the human and for an agent", () => {
    expect(externalName("human")).toBeNull();
    expect(externalName("worker")).toBeNull();
  });
});

describe("isExternal", () => {
  it("is true for an outside session", () => {
    expect(isExternal("external:desktop")).toBe(true);
  });

  for (const caller of ["human", "worker", "system", "eval:x"]) {
    it(`is false for ${caller}`, () => {
      expect(isExternal(caller)).toBe(false);
    });
  }
});
