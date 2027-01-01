import { describe, expect, it } from "vitest";
import { TrustPluginCommand } from "../../../src/features/plugins/commands/trust-plugin/trust-plugin.command.ts";
import { TrustPluginUseCase } from "../../../src/features/plugins/commands/trust-plugin/trust-plugin.use-case.ts";
import { anEntry, FakeEntries, FakeSource } from "./fakes.ts";

describe("TrustPluginUseCase", () => {
  it("pins the hash and returns what it covers", () => {
    const entries = new FakeEntries([anEntry()]);
    const out = new TrustPluginUseCase(entries, new FakeSource()).execute(
      new TrustPluginCommand("audio"),
    );
    expect(out).toEqual({
      id: "audio",
      files: ["agents/mixer/agent.ts"],
      hash: "abc",
    });
    expect(entries.entries[0]?.trustedHash).toBe("abc");
  });

  it("refuses an unknown id or a repo that is gone", () => {
    const source = new FakeSource();
    source.there = false;
    const entries = new FakeEntries([anEntry()]);
    const useCase = new TrustPluginUseCase(entries, source);
    expect(() => useCase.execute(new TrustPluginCommand("nope"))).toThrow(
      "no plugin 'nope'",
    );
    expect(() => useCase.execute(new TrustPluginCommand("audio"))).toThrow(
      "plugin 'audio' is broken: /home/u/audio does not exist",
    );
    expect(entries.entries[0]?.trustedHash).toBe("");
  });
});
