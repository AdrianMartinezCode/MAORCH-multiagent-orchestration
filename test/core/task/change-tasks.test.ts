import { describe, expect, it } from "vitest";
import { EventBus } from "../../../src/adapters/out/memory/event-bus.ts";
import { RunningTurnRegistry } from "../../../src/core/engine/running-turn.registry.ts";
import { AnnounceEndedThreadsUseCase } from "../../../src/core/message/commands/announce-ended-threads/announce-ended-threads.use-case.ts";
import { ChangeTasksCommand } from "../../../src/core/task/commands/change-tasks/change-tasks.command.ts";
import { ChangeTasksUseCase } from "../../../src/core/task/commands/change-tasks/change-tasks.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { FakeClock } from "../fakes/fake-clock.ts";

describe("ChangeTasksUseCase", () => {
  it("applies in the unit of work, then aborts and announces cancelled before queued", async () => {
    const calls: unknown[] = [];
    const cancels = new RunningTurnRegistry(new FakeClock());
    cancels
      .start("m0")
      .addEventListener("abort", () => calls.push("m0 aborted"));
    // As `main/stack.ts` wires it: the registry follows the bus first.
    const events = new EventBus();
    cancels.follow(events);
    events.subscribe((e) => calls.push(e.type));
    const useCase = new ChangeTasksUseCase(
      {
        run: <T>(work: () => T) => {
          calls.push("begin");
          const result = work();
          calls.push("commit");
          return result;
        },
      },
      {
        execute: () => {
          calls.push("apply");
          return {
            queued: [aMessage({ id: "m1" })],
            cancelled: [
              { thread: "th", ids: ["m0"], approvals: [], questions: [] },
            ],
          };
        },
      },
      events,
      new AnnounceEndedThreadsUseCase(events),
    );
    await useCase.execute(new ChangeTasksCommand([]));
    expect(calls).toEqual([
      "begin",
      "apply",
      "commit",
      "m0 aborted",
      "thread_cancelled",
      "message_queued",
    ]);
  });
});
