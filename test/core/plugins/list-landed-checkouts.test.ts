import { describe, expect, it } from "vitest";
import type { TaskEvent } from "../../../src/core/task/domain/model/task-event.ts";
import type { ListTaskEventsOfTypePort } from "../../../src/core/task/ports/in/list-task-events-of-type.port.ts";
import { ListLandedCheckoutsQuery } from "../../../src/features/plugins/queries/list-landed-checkouts/list-landed-checkouts.query.ts";
import { ListLandedCheckoutsUseCase } from "../../../src/features/plugins/queries/list-landed-checkouts/list-landed-checkouts.use-case.ts";

const landed = (taskId: string, checkout: string): TaskEvent => ({
  taskId,
  seq: 1,
  type: "plugin.landed",
  data: { checkout },
  at: "2026-01-01T00:00:00.000Z",
});

const useCase = (events: TaskEvent[]) => {
  const eventsOfType: ListTaskEventsOfTypePort = {
    execute: ({ id, type }) =>
      events.filter((e) => e.taskId === id && e.type === type),
  };
  return new ListLandedCheckoutsUseCase(eventsOfType);
};

describe("ListLandedCheckoutsUseCase", () => {
  it("gives the checkouts the task landed, and no other task's", () => {
    const list = useCase([landed("t_1", "/repo"), landed("t_2", "/other")]);
    expect(list.execute(new ListLandedCheckoutsQuery("t_1"))).toEqual([
      "/repo",
    ]);
  });

  it("is undefined when the task landed nothing", () => {
    const list = useCase([landed("t_2", "/other")]);
    expect(list.execute(new ListLandedCheckoutsQuery("t_1"))).toBeUndefined();
  });
});
