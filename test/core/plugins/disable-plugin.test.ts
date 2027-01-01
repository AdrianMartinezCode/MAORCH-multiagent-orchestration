import { describe, expect, it } from "vitest";
import { DisablePluginCommand } from "../../../src/features/plugins/commands/disable-plugin/disable-plugin.command.ts";
import { DisablePluginUseCase } from "../../../src/features/plugins/commands/disable-plugin/disable-plugin.use-case.ts";
import { anEntry, FakeEntries } from "./fakes.ts";

describe("DisablePluginUseCase", () => {
  it("disables the plugin without forgetting it", () => {
    const entries = new FakeEntries([anEntry()]);
    const out = new DisablePluginUseCase(entries).execute(
      new DisablePluginCommand("audio"),
    );
    expect(out).toEqual(anEntry({ enabled: false }));
    expect(entries.entries).toEqual([out]);
  });

  it("refuses an unknown id", () => {
    const useCase = new DisablePluginUseCase(new FakeEntries());
    expect(() => useCase.execute(new DisablePluginCommand("nope"))).toThrow(
      "no plugin 'nope'",
    );
  });
});
