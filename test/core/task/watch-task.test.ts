import { describe, expect, it } from "vitest";
import { WatchTaskQuery } from "../../../src/core/task/queries/watch-task/watch-task.query.ts";
import { WatchTaskUseCase } from "../../../src/core/task/queries/watch-task/watch-task.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { aTaskEvent } from "../fakes/a-task-event.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { setup } from "./setup.ts";

describe("WatchTaskUseCase", () => {
  it("waits until the deadline and moves the cursor past skipped events", async () => {
    const s = setup();
    s.task("t_1");
    const clock = new FakeClock();
    const useCase = new WatchTaskUseCase(
      { execute: () => ({ task: aTask(), events: [] }) },
      {
        get: (id) => s.tasks.get(id),
        // `tool.called` is no milestone, so the watcher skips it.
        events: (_, after = 0) =>
          after < 7 ? [aTaskEvent({ seq: 7, type: "tool.called" })] : [],
      },
      clock,
    );
    const got = await useCase.execute(new WatchTaskQuery("boss", "t_1", 0, 1));
    expect(got).toMatchObject({ events: [], cursor: 7 });
    expect(clock.time).toBe(1000);
  });
});
