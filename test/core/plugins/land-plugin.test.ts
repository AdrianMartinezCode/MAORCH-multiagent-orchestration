import { describe, expect, it } from "vitest";
import { RecordTaskEventCommand } from "../../../src/core/task/commands/record-task-event/record-task-event.command.ts";
import { LandPluginCommand } from "../../../src/features/plugins/commands/land-plugin/land-plugin.command.ts";
import { LandPluginUseCase } from "../../../src/features/plugins/commands/land-plugin/land-plugin.use-case.ts";
import { LandingRefusedError } from "../../../src/features/plugins/domain/errors/landing-refused.error.ts";
import { FakeLandingGateway, RecordingTaskEvents } from "./fakes.ts";

function setup() {
  const gateway = new FakeLandingGateway();
  const events = new RecordingTaskEvents();
  const useCase = new LandPluginUseCase(gateway, events);
  const land = (taskId?: string) =>
    useCase.execute(
      new LandPluginCommand("dev", "th", "/repo/", "main", "s1", taskId),
    );
  return { gateway, events, land };
}

describe("LandPluginUseCase", () => {
  it("checks in order, reads HEAD before the ancestry check and fast-forwards", () => {
    const s = setup();
    expect(s.land()).toEqual({
      landed: "s1",
      branch: "main",
      from: "h0",
      files: [".agentbus/plugin.md"],
    });
    expect(s.gateway.calls).toEqual([
      "source",
      "branch",
      "clean",
      "head",
      "fast_forward",
      "paths",
      "fastForward s1",
    ]);
    expect(s.events.recorded).toEqual([]);
  });

  it("records plugin.landed on the task", () => {
    const s = setup();
    s.land("t_1");
    expect(s.events.recorded).toEqual([
      new RecordTaskEventCommand("t_1", "plugin.landed", {
        checkout: "/repo",
        sha: "s1",
      }),
    ]);
  });

  it("refuses at the first failing check and fast-forwards nothing", () => {
    const s = setup();
    s.gateway.current = "dev";
    s.gateway.status = " M a";
    expect(() => s.land("t_1")).toThrow(LandingRefusedError);
    expect(() => s.land("t_1")).toThrow(
      "land_plugin: the checkout is on 'dev', not 'main'; it lands only on the branch you named",
    );
    expect(s.gateway.calls).not.toContain("clean");
    expect(s.gateway.calls).not.toContain("fastForward s1");
    expect(s.events.recorded).toEqual([]);
  });

  it("refuses a task branch that moved since the approval", () => {
    const s = setup();
    s.gateway.sourceHead = "s2";
    expect(() => s.land()).toThrow(
      "land_plugin: the task branch 'task/dev/th' moved since the approval, so s1 is not what it holds now; ask again",
    );
    expect(s.gateway.calls).toEqual(["source"]);
  });

  it("refuses a path outside the plugin folder", () => {
    const s = setup();
    s.gateway.path = "README.md";
    expect(() => s.land()).toThrow("'README.md' is outside .agentbus/");
    expect(s.gateway.calls).not.toContain("fastForward s1");
  });
});
