import { describe, expect, it } from "vitest";
import { ReadTaskFeedQuery } from "../../../src/core/task/queries/read-task-feed/read-task-feed.query.ts";
import { ReadTaskFeedUseCase } from "../../../src/core/task/queries/read-task-feed/read-task-feed.use-case.ts";
import { aTaskEvent } from "../fakes/a-task-event.ts";
import { setup } from "./setup.ts";

describe("ReadTaskFeedUseCase", () => {
  it("skips other callers' tasks but moves the cursor past them", () => {
    const s = setup();
    s.task("t_1", "working", { requestedBy: "x" });
    const useCase = new ReadTaskFeedUseCase({
      get: (id) => s.tasks.get(id),
      chain: (id) => s.tasks.chain(id),
      eventsSince: (cursor) =>
        cursor < 9
          ? [{ ...aTaskEvent({ type: "task.state" }), cursor: 9 }]
          : [],
    });
    const read = (cursor: number) =>
      useCase.execute(new ReadTaskFeedQuery("boss", cursor));
    expect(read(0)).toEqual({ lines: [], cursor: 9 });
    expect(read(9)).toEqual({ lines: [], cursor: 9 });
  });
});
