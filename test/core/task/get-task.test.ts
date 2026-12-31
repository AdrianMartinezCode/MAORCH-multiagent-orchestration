import { describe, expect, it, vi } from "vitest";
import { GetTaskQuery } from "../../../src/core/task/queries/get-task/get-task.query.ts";
import { GetTaskUseCase } from "../../../src/core/task/queries/get-task/get-task.use-case.ts";
import { aTaskEvent } from "../fakes/a-task-event.ts";
import { setup } from "./setup.ts";

describe("GetTaskUseCase", () => {
  const make = () => {
    const s = setup();
    s.task("t_1");
    const events = vi.fn(() =>
      Array.from({ length: 25 }, (_, seq) => aTaskEvent({ seq })),
    );
    const useCase = new GetTaskUseCase({
      chain: (id) => s.tasks.chain(id),
      events,
    });
    return { useCase, events };
  };

  it("returns the task with its last 20 events", () => {
    const { useCase } = make();
    const got = useCase.execute(new GetTaskQuery("boss", "t_1"));
    expect(got.task.id).toBe("t_1");
    expect(got.events).toHaveLength(20);
    expect(got.events[0]?.seq).toBe(5);
  });

  it("reads no events when recent is 0", () => {
    const { useCase, events } = make();
    useCase.execute(new GetTaskQuery("boss", "t_1", 0));
    expect(events).not.toHaveBeenCalled();
  });

  it("hides a task the caller did not ask for", () => {
    const { useCase } = make();
    expect(() => useCase.execute(new GetTaskQuery("other", "t_1"))).toThrow(
      "no task t_1 of yours",
    );
  });
});
