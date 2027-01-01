import { describe, expect, it } from "vitest";
import { UntrustPluginCommand } from "../../../src/features/plugins/commands/untrust-plugin/untrust-plugin.command.ts";
import { UntrustPluginUseCase } from "../../../src/features/plugins/commands/untrust-plugin/untrust-plugin.use-case.ts";
import { anEntry, FakeEntries } from "./fakes.ts";

describe("UntrustPluginUseCase", () => {
  it("forgets the pinned hash", () => {
    const entries = new FakeEntries([anEntry({ trustedHash: "abc" })]);
    new UntrustPluginUseCase(entries).execute(
      new UntrustPluginCommand("audio"),
    );
    expect(entries.entries).toEqual([anEntry()]);
  });

  it("refuses an unknown id", () => {
    const useCase = new UntrustPluginUseCase(new FakeEntries());
    expect(() => useCase.execute(new UntrustPluginCommand("nope"))).toThrow(
      "no plugin 'nope'",
    );
  });
});
