// @vitest-environment jsdom
// A task "needs you" only when it is input-required and a human asked for it.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskList } from "../src/components/TaskList.tsx";
import { TaskState } from "../src/components/TaskTree.tsx";
import { filterCounts, taskTree } from "../src/task-list.ts";
import type { Task } from "../src/wire.ts";

const AT = "2026-12-01T10:00:00.000Z";
const task = (id: string, requestedBy: string): Task => ({
  id,
  agent: "builder",
  requestedBy,
  thread: `task:${id}`,
  input: "do it",
  state: "input-required",
  costUsd: 0,
  createdAt: AT,
  updatedAt: AT,
});
const tasks = [task("t_human", "human"), task("t_lead", "lead")];
const ids = (rows: ReturnType<typeof taskTree>) => rows.map((r) => r.task.id);

afterEach(cleanup);

describe("needs you", () => {
  it("counts only the input-required tasks a human asked for", () => {
    const counts = filterCounts(tasks);
    expect(counts["needs-you"]).toBe(1);
    expect(counts.open).toBe(2);
    expect(counts.all).toBe(2);
  });

  it("lists a lead-requested question under open and all, not under needs you", () => {
    expect(ids(taskTree(tasks, "needs-you"))).toEqual(["t_human"]);
    expect(ids(taskTree(tasks, "open"))).toContain("t_lead");
    expect(ids(taskTree(tasks, "all"))).toContain("t_lead");
  });

  it("words the state by who has to answer", () => {
    render(<TaskState state="input-required" requestedBy="human" />);
    expect(screen.getByText("needs you")).toBeTruthy();
    cleanup();
    render(<TaskState state="input-required" requestedBy="lead" />);
    expect(screen.getByText("input required")).toBeTruthy();
    expect(screen.queryByText("needs you")).toBeNull();
  });

  it("does not say needs you on the row of an outside caller's task", () => {
    render(
      <TaskList
        tasks={[task("t_out", "outside-caller")]}
        teams={[]}
        selected={null}
        onSelect={vi.fn()}
        onNew={vi.fn()}
      />,
    );
    const row = screen.getByText("do it").closest(".task-item") as HTMLElement;
    expect(row.textContent).not.toContain("needs you");
    expect(row.textContent).toContain("input required");
  });
});
