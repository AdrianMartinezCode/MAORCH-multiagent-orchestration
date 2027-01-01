import { describe, expect, it } from "vitest";
import { EnablePluginCommand } from "../../../src/features/plugins/commands/enable-plugin/enable-plugin.command.ts";
import { EnablePluginUseCase } from "../../../src/features/plugins/commands/enable-plugin/enable-plugin.use-case.ts";
import { anEntry, FakeEntries } from "./fakes.ts";

describe("EnablePluginUseCase", () => {
  it("enables the plugin and keeps its trust", () => {
    const entries = new FakeEntries([
      anEntry({ enabled: false, trustedHash: "abc" }),
    ]);
    const out = new EnablePluginUseCase(entries).execute(
      new EnablePluginCommand("audio"),
    );
    expect(out).toEqual(anEntry({ trustedHash: "abc" }));
    expect(entries.entries).toEqual([out]);
  });

  it("refuses an unknown id", () => {
    const useCase = new EnablePluginUseCase(new FakeEntries());
    expect(() => useCase.execute(new EnablePluginCommand("nope"))).toThrow(
      "no plugin 'nope'",
    );
  });
});
