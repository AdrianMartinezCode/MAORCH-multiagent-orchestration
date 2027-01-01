// @vitest-environment jsdom
// A waiting run "needs you" only when the human requested its task.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/api.ts";
import { WorkflowDetailPane } from "../src/components/WorkflowDetailPane.tsx";
import { AdaptivePanel } from "../src/components/workflow-kinds/AdaptivePanel.tsx";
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

const plan = (requestedBy: "human" | "lead") => ({
  task: "t_0000000a",
  workflow: "adaptive-change",
  title: "Redesign the page",
  state: "input-required",
  requestedBy,
  version: 1,
  size: "small",
  rationale: "One step.",
  risks: [],
  approval: "pending",
  steps: [],
  current: [],
  done: 0,
  total: 0,
  revisions: [],
  updatedAt: "2026-12-09T13:02:11.000Z",
});

const views: [string, (by: "human" | "lead") => void][] = [
  [
    "the runs table",
    (by) => {
      vi.spyOn(api, "workflow").mockResolvedValue({
        ...base,
        runs: [waiting(by)],
      });
      render(<WorkflowDetailPane name="dev-change" onOpen={vi.fn()} />);
    },
  ],
  [
    "an adaptive plan",
    (by) => {
      render(
        <AdaptivePanel
          detail={{
            ...base,
            kind: "adaptive",
            kindView: {
              settings: { maxSteps: 3, sizes: [] },
              library: [],
              plans: [plan(by)],
            },
          }}
          onOpen={vi.fn()}
        />,
      );
    },
  ],
];

const stateWord = () =>
  document.querySelector(".task-state.input-required")?.textContent;

describe.each(views)("%s", (_, show) => {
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
