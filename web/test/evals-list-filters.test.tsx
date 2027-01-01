// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EvalReportView } from "../../src/contract/evals.ts";
import type { LabellingItem } from "../../src/features/evals/domain/labelling.ts";
import { EvalsView } from "../src/components/EvalsView.tsx";
import type { TeamView } from "../src/wire.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ago = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

const item = (taskId: string, agent: string, days = 0): LabellingItem => ({
  taskId,
  rubric: "overall",
  rubricSha: "abcdef1234567890",
  agent,
  state: "queued",
  reason: null,
  labelTaskId: null,
  attempts: 0,
  startedAt: null,
  label: null,
  agentVerdict: null,
  rationale: null,
  evidence: [],
  costUsd: null,
  error: null,
  judges: [],
  feedback: null,
  judgedAt: ago(days),
});
const items = [
  item("t_build", "builder"),
  item("t_train", "trainer"),
  item("t_old", "builder", 40),
];

const report = (
  id: string,
  target: string,
  what: string,
  days = 0,
): EvalReportView => ({
  id,
  target,
  tasks: [],
  kind: "bug",
  what,
  expected: null,
  reporter: "human",
  status: "open",
  investigation_task: null,
  verdict: null,
  created_at: ago(days),
});
const reports = [
  report("rp_build", "builder", "Skipped the tests"),
  report("rp_train", "trainer", "Lost the checkpoint"),
  report("rp_old", "builder", "Forgot the changelog", 40),
];

const serve = () =>
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const { pathname, searchParams } = new URL(
      String(input),
      "http://localhost",
    );
    const state = searchParams.get("state");
    const json = (data: unknown) => new Response(JSON.stringify(data));
    if (pathname === "/api/evals/labelling")
      return json({
        settings: { enabled: true, maxRunning: 2, dailyUsd: 5, taskUsd: 1 },
        today: { spentUsd: 0, capUsd: 5 },
        counts: {
          queued: items.length,
          working: 0,
          labelled: 0,
          needs_human: 0,
          failed: 0,
        },
        items: items.filter((i) => !state || i.state === state),
      });
    if (pathname === "/api/evals/calibration") return json([]);
    if (pathname === "/api/evals/reports") return json({ reports });
    return json({ since: null, bucket: "week", scorecards: [], errors: [] });
  });

const team = (id: string, name: string, member: string): TeamView => ({
  id,
  name,
  description: "",
  lead: "builder",
  members: [member],
  workflows: [],
});

const open = (sub: string, query: Record<string, string>) => {
  serve();
  return render(
    <EvalsView
      sub={sub}
      detail={null}
      query={query}
      teams={[team("dev", "Dev", "builder"), team("ml", "ML", "trainer")]}
      names={{ builder: "Builder", trainer: "Trainer" }}
      onRoute={() => {}}
    />,
  );
};

const task = (c: HTMLElement, id: string) =>
  c.querySelector(`[data-key="${id}:overall"]`);
const shown = (c: HTMLElement, id: string) =>
  waitFor(() => expect(task(c, id), `the item ${id}`).toBeTruthy());

describe("the filters of the labels list", () => {
  it("shows only the chosen team's labels", async () => {
    const { container } = open("labels", { team: "ml" });
    await shown(container, "t_train");
    expect(task(container, "t_build")).toBeNull();
    expect(task(container, "t_old")).toBeNull();
  });

  it("hides labels judged before the chosen range", async () => {
    const { container } = open("labels", { range: "4w" });
    await shown(container, "t_build");
    expect(task(container, "t_old")).toBeNull();
  });

  it("says when no labels match the filters", async () => {
    open("labels", { source: "plugins" });
    expect(
      await screen.findByText("No labels match these filters."),
    ).toBeTruthy();
  });
});

describe("the filters of the behaviour reports list", () => {
  it("shows only the chosen team's reports", async () => {
    open("reports", { team: "ml" });
    await screen.findByText("Lost the checkpoint");
    expect(screen.queryByText("Skipped the tests")).toBeNull();
    expect(screen.queryByText("Forgot the changelog")).toBeNull();
  });

  it("says when no reports match the filters", async () => {
    open("reports", { source: "plugins" });
    expect(
      await screen.findByText("No behaviour reports match these filters."),
    ).toBeTruthy();
  });

  it("hides reports filed before the chosen range", async () => {
    open("reports", { range: "4w" });
    await screen.findByText("Skipped the tests");
    expect(screen.queryByText("Forgot the changelog")).toBeNull();
  });
});
