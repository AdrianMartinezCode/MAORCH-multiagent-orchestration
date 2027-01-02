import { describe, expect, it } from "vitest";
import { ChangeLabellingSettingsCommand } from "../../../src/features/evals/commands/change-labelling-settings/change-labelling-settings.command.ts";
import { ChangeLabellingSettingsUseCase } from "../../../src/features/evals/commands/change-labelling-settings/change-labelling-settings.use-case.ts";
import { FakeLabelJobs } from "./label-fakes.ts";

describe("ChangeLabellingSettingsUseCase", () => {
  it("changes the fields given and answers the settings now", () => {
    const jobs = new FakeLabelJobs();
    const useCase = new ChangeLabellingSettingsUseCase(jobs);
    const expected = {
      enabled: false,
      maxRunning: 2,
      dailyUsd: 4,
      taskUsd: 0.5,
    };
    expect(
      useCase.execute(
        new ChangeLabellingSettingsCommand({ enabled: false, dailyUsd: 4 }),
      ),
    ).toEqual(expected);
    expect(jobs.current).toEqual(expected);
  });
});
