import { describe, expect, it } from "vitest";
import { AnnounceEndedThreadsCommand } from "../../../src/core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { ListTasksQuery } from "../../../src/core/task/queries/list-tasks/list-tasks.query.ts";
import { UnregisterPluginCommand } from "../../../src/features/plugins/commands/unregister-plugin/unregister-plugin.command.ts";
import { UnregisterPluginUseCase } from "../../../src/features/plugins/commands/unregister-plugin/unregister-plugin.use-case.ts";
import { PluginError } from "../../../src/features/plugins/domain/errors/plugin.error.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aTask } from "../fakes/a-task.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import {
  anEntry,
  FakeEntries,
  RecordingAnnounce,
  StubApplyTaskChanges,
  StubListTasks,
} from "./fakes.ts";

function setup() {
  const log: string[] = [];
  const entries = new FakeEntries([anEntry()], log);
  const list = new StubListTasks([
    aTask({ id: "t_open", agent: "audio.mixer" }),
    aTask({ id: "t_done", agent: "audio.mixer", state: "completed" }),
    aTask({ id: "t_like", agent: "audiobook.mixer" }),
  ]);
  const apply = new StubApplyTaskChanges(log);
  const announce = new RecordingAnnounce(log);
  const unitOfWork = new ImmediateUnitOfWork();
  const events = new RecordingEvents(() => log.push("publish"));
  const useCase = new UnregisterPluginUseCase(
    entries,
    list,
    apply,
    announce,
    {
      run: <T>(work: () => T): T => {
        log.push("begin");
        const out = unitOfWork.run(work);
        log.push("commit");
        return out;
      },
    },
    events,
  );
  return { log, entries, list, apply, announce, events, useCase };
}

function refusal(run: () => void): PluginError {
  try {
    run();
  } catch (e) {
    if (e instanceof PluginError) return e;
    throw e;
  }
  throw new Error("expected a refusal");
}

describe("UnregisterPluginUseCase", () => {
  it("refuses an unknown id", () => {
    const s = setup();
    const run = () => s.useCase.execute(new UnregisterPluginCommand("nope"));
    expect(refusal(run).code).toBe("unknown_plugin");
    expect(s.log).toEqual([]);
  });

  it("refuses while the plugin has open tasks, naming them", () => {
    const s = setup();
    const run = () => s.useCase.execute(new UnregisterPluginCommand("audio"));
    const err = refusal(run);
    expect(err.code).toBe("open_tasks");
    expect(err.tasks).toEqual(["t_open"]);
    expect(s.log).toEqual([]);
    expect(s.entries.entries).toHaveLength(1);
  });

  it("asks for every task, not only the latest 500", () => {
    const s = setup();
    s.list.tasks = [];
    expect(s.useCase.execute(new UnregisterPluginCommand("audio"))).toEqual({
      id: "audio",
      cancelled: [],
    });
    expect(s.list.asked).toEqual([
      new ListTasksQuery("human", true, true, 1_000_000),
    ]);
    expect(s.entries.entries).toEqual([]);
  });

  it("with force cancels in a unit of work, announces, publishes and then writes", () => {
    const s = setup();
    const message = aMessage();
    const ended = { thread: "x", ids: ["m"], approvals: [], questions: [] };
    s.apply.result = { queued: [message], cancelled: [ended] };
    const out = s.useCase.execute(new UnregisterPluginCommand("audio", true));
    expect(out).toEqual({ id: "audio", cancelled: ["t_open"] });
    expect(s.apply.applied).toEqual([
      new ApplyTaskChangesCommand([
        {
          op: "cancel",
          taskId: "t_open",
          by: "human",
          reason: "plugin removed",
        },
      ]),
    ]);
    expect(s.announce.announced).toEqual([
      new AnnounceEndedThreadsCommand([ended]),
    ]);
    expect(s.events.emitted).toEqual([{ type: "message_queued", message }]);
    expect(s.log).toEqual([
      "begin",
      "apply",
      "commit",
      "announce",
      "publish",
      "write",
    ]);
    expect(s.entries.entries).toEqual([]);
  });
});
