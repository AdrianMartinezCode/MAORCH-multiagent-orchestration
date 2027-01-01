import { describe, expect, it } from "vitest";
import { ChangeTraceSettingsCommand } from "../../../src/core/gate/commands/change-trace-settings/change-trace-settings.command.ts";
import { ChangeTraceSettingsUseCase } from "../../../src/core/gate/commands/change-trace-settings/change-trace-settings.use-case.ts";
import { InvalidTraceSettingsError } from "../../../src/core/gate/domain/errors/invalid-trace-settings.error.ts";
import type { TraceSettings } from "../../../src/core/gate/domain/model/trace-settings.ts";
import { FakeRuleReader } from "../fakes/fake-rule.reader.ts";
import { FakeTraceSettingsRepository } from "../fakes/fake-trace-settings.repository.ts";

const OLD: TraceSettings = { default: "off", agents: { boss: "all" } };

function setup({ checkIds = true } = {}) {
  const settings = new FakeTraceSettingsRepository(OLD);
  const rules = new FakeRuleReader();
  rules.ids = ["boss", "worker"];
  const useCase = new ChangeTraceSettingsUseCase(
    settings,
    checkIds ? rules : null,
  );
  const run = (value: unknown) =>
    useCase.execute(new ChangeTraceSettingsCommand(value));
  return { run, settings };
}

describe("ChangeTraceSettingsUseCase", () => {
  it("stores the settings and returns them", () => {
    const s = setup();
    const next = { default: "all", agents: { worker: "off" } };
    expect(s.run(next)).toEqual(next);
    expect(s.settings.get()).toEqual(next);
  });

  it("returns the stored settings with missing fields defaulted", () => {
    const s = setup();
    expect(s.run({})).toEqual({ default: "non_allow", agents: {} });
  });

  it.each([
    ["a value that is not an object", "all"],
    ["an unknown default mode", { default: "some" }],
    ["an unknown agent mode", { agents: { boss: "some" } }],
    ["agents that are not an object", { agents: ["boss"] }],
    ["an agent the rules do not know", { agents: { ghost: "all" } }],
  ])("refuses %s and keeps the old setting", (_name, value) => {
    const s = setup();
    expect(() => s.run(value)).toThrow(InvalidTraceSettingsError);
    expect(s.settings.get()).toEqual(OLD);
  });

  it("names the unknown agent", () => {
    const s = setup();
    expect(() => s.run({ agents: { ghost: "all" } })).toThrow(
      "unknown agent 'ghost'",
    );
  });

  it("checks no agent id without rules", () => {
    const s = setup({ checkIds: false });
    const next = { default: "off", agents: { ghost: "all" } };
    expect(s.run(next)).toEqual(next);
  });
});
