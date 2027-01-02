import { describe, expect, it } from "vitest";
import { DEFAULT_REACTION_SETTINGS } from "../../../src/features/feedback/domain/model/feedback-values.ts";
import { GetReactionSettingsQuery } from "../../../src/features/feedback/queries/get-reaction-settings/get-reaction-settings.query.ts";
import { GetReactionSettingsUseCase } from "../../../src/features/feedback/queries/get-reaction-settings/get-reaction-settings.use-case.ts";
import { clock, FakeReactionReads, FakeReactionSettings } from "./fakes.ts";

describe("GetReactionSettingsUseCase", () => {
  it("returns the settings and the calls made this UTC day", () => {
    const reads = new FakeReactionReads();
    reads.used = 3;
    const useCase = new GetReactionSettingsUseCase(
      new FakeReactionSettings(),
      reads,
      clock,
    );
    expect(useCase.execute(new GetReactionSettingsQuery())).toEqual({
      settings: DEFAULT_REACTION_SETTINGS,
      usedToday: 3,
    });
    expect(reads.days).toEqual(["2026-01-02"]);
  });
});
