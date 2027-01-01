import { describe, expect, it } from "vitest";
import { RecordTaskEventCommand } from "../../../src/core/task/commands/record-task-event/record-task-event.command.ts";
import { RegisterPluginCommand } from "../../../src/features/plugins/commands/register-plugin/register-plugin.command.ts";
import { RegisterPluginUseCase } from "../../../src/features/plugins/commands/register-plugin/register-plugin.use-case.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import {
  anEntry,
  FakeEntries,
  FakeSource,
  RecordingTaskEvents,
} from "./fakes.ts";

function setup(entries = new FakeEntries()) {
  const source = new FakeSource();
  const events = new RecordingTaskEvents();
  const useCase = new RegisterPluginUseCase(
    entries,
    source,
    new FakeClock(),
    events,
  );
  return { entries, source, events, useCase };
}

describe("RegisterPluginUseCase", () => {
  it("writes an untrusted entry limited to its repo", () => {
    const s = setup();
    const entry = s.useCase.execute(new RegisterPluginCommand("/home/u/audio"));
    expect(entry).toEqual(anEntry({ addedAt: "1970-01-01T00:00:00.000Z" }));
    expect(s.entries.entries).toEqual([entry]);
    expect(s.events.recorded).toEqual([]);
  });

  it("records plugin.registered on the task, after the registry write", () => {
    const log: string[] = [];
    const events = new RecordingTaskEvents(log);
    const useCase = new RegisterPluginUseCase(
      new FakeEntries([], log),
      new FakeSource(),
      new FakeClock(),
      events,
    );
    useCase.execute(
      new RegisterPluginCommand("/home/u/audio", undefined, "t_1"),
    );
    expect(log).toEqual(["write", "record"]);
    expect(events.recorded).toEqual([
      new RecordTaskEventCommand("t_1", "plugin.registered", {
        plugin: "audio",
        repo: "/home/u/audio",
      }),
    ]);
  });

  it("refuses a path that is not a git repo, outside home or a duplicate", () => {
    const run = (s: ReturnType<typeof setup>) => () =>
      s.useCase.execute(
        new RegisterPluginCommand("/home/u/audio", undefined, "t_1"),
      );
    const notGit = setup();
    notGit.source.gitRepo = false;
    expect(run(notGit)).toThrow("is not a git repo");
    const outside = setup();
    outside.source.home = false;
    expect(run(outside)).toThrow("is outside the home folder");
    const twice = setup(new FakeEntries([anEntry()]));
    expect(run(twice)).toThrow("already registered");
    expect(twice.events.recorded).toEqual([]);
  });
});
