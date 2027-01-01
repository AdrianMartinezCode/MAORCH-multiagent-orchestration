import { describe, expect, it } from "vitest";
import { ListRegisteredPluginsQuery } from "../../../src/features/plugins/queries/list-registered-plugins/list-registered-plugins.query.ts";
import { ListRegisteredPluginsUseCase } from "../../../src/features/plugins/queries/list-registered-plugins/list-registered-plugins.use-case.ts";
import { anEntry, FakeEntries, FakeSource } from "./fakes.ts";

function setup() {
  const source = new FakeSource();
  const useCase = new ListRegisteredPluginsUseCase(
    new FakeEntries([anEntry({ trustedHash: "abc" })]),
    source,
    "/server",
  );
  const list = () => useCase.execute(new ListRegisteredPluginsQuery());
  return { source, list };
}

describe("ListRegisteredPluginsUseCase", () => {
  it("shows each plugin with its trust and what it loads", () => {
    const s = setup();
    s.source.trust = "current";
    expect(s.list()).toMatchObject([
      {
        id: "audio",
        name: "Audio",
        trust: "current",
        broken: null,
        agents: ["audio.mixer"],
        errors: [],
      },
    ]);
    expect(s.source.inspected).toEqual([["/home/u/audio", "/server", "abc"]]);
  });

  it("shows a broken plugin without inspecting it", () => {
    const s = setup();
    s.source.found = { repo: false, manifest: false };
    expect(s.list()).toMatchObject([
      { broken: "repo not found at /home/u/audio", trust: "stale", agents: [] },
    ]);
    expect(s.source.inspected).toEqual([]);
  });
});
