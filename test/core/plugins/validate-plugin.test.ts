import { describe, expect, it } from "vitest";
import { ValidatePluginQuery } from "../../../src/features/plugins/queries/validate-plugin/validate-plugin.query.ts";
import { ValidatePluginUseCase } from "../../../src/features/plugins/queries/validate-plugin/validate-plugin.use-case.ts";
import { anEntry, FakeEntries, FakeSource } from "./fakes.ts";

function setup() {
  const source = new FakeSource();
  const useCase = new ValidatePluginUseCase(
    new FakeEntries([anEntry({ trustedHash: "abc" })]),
    source,
    { ids: () => ["mixer"] },
    "/server",
  );
  const validate = (target: string) =>
    useCase.execute(new ValidatePluginQuery(target));
  return { source, validate };
}

describe("ValidatePluginUseCase", () => {
  it("validates a registered id with its trusted hash and warns of core overlap", () => {
    const s = setup();
    s.source.trust = "current";
    expect(s.validate("audio")).toMatchObject({
      id: "audio",
      path: "/home/u/audio",
      agents: ["audio.mixer"],
      errors: [],
      warnings: [{ code: "overlaps_core" }],
      trust: "current",
    });
    expect(s.source.inspected).toEqual([["/home/u/audio", "/server", "abc"]]);
  });

  it("validates an unregistered repo path as untrusted code", () => {
    const s = setup();
    expect(s.validate("/home/u/other").path).toBe("/home/u/other");
    expect(s.source.inspected).toEqual([["/home/u/other", "/server", ""]]);
  });

  it("refuses a target that is neither registered nor a folder", () => {
    const s = setup();
    s.source.there = false;
    expect(() => s.validate("/nowhere")).toThrow(
      "'/nowhere' is neither a registered plugin nor a folder",
    );
  });
});
