// @vitest-environment jsdom
// The task panel follows its subtasks through the page's task list.
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TaskPanel } from "../src/components/TaskPanel.tsx";
import type { TaskDetail } from "../src/tasks.ts";
import type { Task } from "../src/wire.ts";

vi.mock("../src/api.ts", () => ({
  api: { task: vi.fn(), replyTask: vi.fn() },
}));
const { api } = await import("../src/api.ts");

const AT = "2026-12-01T10:00:00.000Z";
const task = (over: Partial<Task>): Task => ({
  id: "t_1",
  agent: "builder",
  requestedBy: "human",
  thread: "task:t_1",
  input: "do it",
  state: "working",
  costUsd: 0,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const child = (over: Partial<Task>) =>
  task({ id: "t_2", agent: "tester", parentTaskId: "t_1", ...over });
const detail = (children: Task[], over: Partial<Task> = {}): TaskDetail => ({
  task: task(over),
  events: [],
  children,
  chain: [],
});

beforeEach(() => {
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const props = {
  id: "t_1",
  teams: [],
  onTask: vi.fn(),
  onThread: vi.fn(),
  onError: vi.fn(),
  onChanged: vi.fn(),
};
const open = async (first: TaskDetail, tasks: Task[]) => {
  vi.mocked(api.task).mockResolvedValue(first);
  const view = render(<TaskPanel {...props} tasks={tasks} />);
  await screen.findByText("Task for builder");
  return async (next: TaskDetail, listed: Task[]) => {
    vi.mocked(api.task).mockResolvedValue(next);
    await act(async () =>
      view.rerender(<TaskPanel {...props} tasks={listed} />),
    );
  };
};
const runs = () => within(screen.getByRole("list", { name: "Runs" }));

describe("the task panel and its subtasks", () => {
  it("shows a subtask's new state when the listed tasks change it", async () => {
    const before = child({ state: "working" });
    const update = await open(detail([before]), [task({}), before]);
    expect(runs().getByText("working")).toBeTruthy();
    const next = child({ state: "canceled" });
    await update(detail([next]), [task({}), next]);
    expect(runs().getByText("cancelled")).toBeTruthy();
  });

  it("shows a subtask that appears in the listed tasks", async () => {
    const first = child({});
    const update = await open(detail([first]), [task({}), first]);
    const added = child({ id: "t_3", agent: "reviewer" });
    await update(detail([first, added]), [task({}), first, added]);
    expect(runs().getByText("Task for reviewer")).toBeTruthy();
  });

  it("keeps the typed answer when a subtask change refreshes the panel", async () => {
    const asked = (c: Task): TaskDetail => ({
      ...detail([c], { state: "input-required" }),
      events: [
        {
          taskId: "t_1",
          seq: 3,
          type: "task.state",
          data: { state: "input-required", question: "Which audience?" },
          at: AT,
        },
      ] as unknown as TaskDetail["events"],
    });
    const before = child({ state: "working" });
    const update = await open(asked(before), [before]);
    fireEvent.change(screen.getByRole("textbox", { name: "answer" }), {
      target: { value: "Engin" },
    });
    const next = child({ state: "canceled" });
    await update(asked(next), [next]);
    expect(runs().getByText("cancelled")).toBeTruthy();
    const box = screen.getByRole("textbox", { name: "answer" });
    expect((box as HTMLTextAreaElement).value).toBe("Engin");
  });

  it("reads the task again for its own subtasks only, not unrelated tasks", async () => {
    const mine = child({});
    const other = task({ id: "t_9", parentTaskId: "t_8" });
    const update = await open(detail([mine]), [mine, other]);
    expect(api.task).toHaveBeenCalledTimes(1);
    const otherDone: Task = { ...other, state: "completed" };
    await update(detail([mine]), [mine, otherDone]);
    expect(api.task).toHaveBeenCalledTimes(1);
    const mineDone = child({ state: "completed" });
    await update(detail([mineDone]), [mineDone, otherDone]);
    expect(api.task).toHaveBeenCalledTimes(2);
  });
});
