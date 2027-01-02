// @vitest-environment jsdom
// A waiting run "needs you" only when the human requested its task.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.ts";
import { WorkflowDetailPane } from "../src/components/WorkflowDetailPane.tsx";
import type { WorkflowDetail } from "../src/wire.ts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const base: WorkflowDetail = {
  name: "dev-change",
  owner: "team",
  ownerId: "dev",
  files: 1,
  subWorkflows: 0,
  attachedBy: [],
  errors: [],
  dir: "/x/dev-change",
  body: "Take a change to a merged branch.",
  steps: [],
  runs: [],
};

const waiting = (requestedBy: "human" | "lead") => ({
  task: "t_0000000a",
  title: "Redesign the page",
  state: "input-required" as const,
  requestedBy,
  costUsd: 0,
  steps: 0,
  thread: "task:t_0000000a",
  createdAt: "2026-12-09T13:02:11.000Z",
});

const show = (by: "human" | "lead") => {
  vi.spyOn(api, "workflow").mockResolvedValue({ ...base, runs: [waiting(by)] });
  render(<WorkflowDetailPane name="dev-change" onOpen={vi.fn()} />);
};

const stateWord = () =>
  document.querySelector(".task-state.input-required")?.textContent;

describe("the runs table", () => {
  it("says needs you for a task the human requested", async () => {
    show("human");
    await screen.findByText("Redesign the page");
    expect(stateWord()).toBe("needs you");
  });

  it("does not say needs you for a task an agent requested", async () => {
    show("lead");
    await screen.findByText("Redesign the page");
    expect(stateWord()).toBeTruthy();
    expect(stateWord()).not.toBe("needs you");
  });
});
