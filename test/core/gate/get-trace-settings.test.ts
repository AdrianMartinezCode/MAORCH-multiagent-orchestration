import { describe, expect, it } from "vitest";
import { GetTraceSettingsQuery } from "../../../src/core/gate/queries/get-trace-settings/get-trace-settings.query.ts";
import { GetTraceSettingsUseCase } from "../../../src/core/gate/queries/get-trace-settings/get-trace-settings.use-case.ts";
import { FakeGateTraceRepository } from "../fakes/fake-gate-trace.repository.ts";
import { FakeTraceSettingsRepository } from "../fakes/fake-trace-settings.repository.ts";

describe("GetTraceSettingsUseCase", () => {
  it("reports the settings with what the trace store holds and its caps", () => {
    const traces = new FakeGateTraceRepository();
    traces.traces.set(1, "{}");
    traces.bytes = 42;
    const useCase = new GetTraceSettingsUseCase(
      new FakeTraceSettingsRepository({ default: "all", agents: {} }),
      traces,
    );
    expect(useCase.execute(new GetTraceSettingsQuery())).toEqual({
      settings: { default: "all", agents: {} },
      stats: { traces: 1, bytes: 42, maxBytes: 1000, maxDays: 30 },
    });
  });
});
