import { describe, expect, it } from "vitest";
import { ChangeReactionSettingsCommand } from "../../../src/features/feedback/commands/change-reaction-settings/change-reaction-settings.command.ts";
import { ChangeReactionSettingsUseCase } from "../../../src/features/feedback/commands/change-reaction-settings/change-reaction-settings.use-case.ts";
import { FakeReactionSettings } from "./fakes.ts";

const setup = () => {
  const settings = new FakeReactionSettings({
    enabled: false,
    dailyCap: 7,
    model: "sonnet",
  });
  return { settings, useCase: new ChangeReactionSettingsUseCase(settings) };
};

describe("ChangeReactionSettingsUseCase", () => {
  it("changes the given keys and keeps the others", () => {
    const { settings, useCase } = setup();
    useCase.execute(new ChangeReactionSettingsCommand({ enabled: true }));
    expect(settings.stored).toEqual({
      enabled: true,
      dailyCap: 7,
      model: "sonnet",
    });
  });

  it("refuses a value out of range and stores nothing", () => {
    const { settings, useCase } = setup();
    expect(() =>
      useCase.execute(new ChangeReactionSettingsCommand({ dailyCap: 0 })),
    ).toThrow("'dailyCap' must be a whole number from 1 to 10000");
    expect(settings.stored.dailyCap).toBe(7);
  });
});
