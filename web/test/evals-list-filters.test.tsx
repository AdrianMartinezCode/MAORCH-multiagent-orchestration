// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EvalReportView } from "../../src/contract/evals.ts";
import type { LabellingItem } from "../../src/features/evals/domain/model/labelling-item.ts";
import { EvalsView } from "../src/components/EvalsView.tsx";
import { markSeen } from "../src/evalsSeen.ts";
import type { TeamView } from "../src/wire.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  items.length = 3;
  reports.length = 3;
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
          queued: items.filter((i) => i.state === "queued").length,
          working: 0,
          labelled: 0,
          needs_human: items.filter((i) => i.state === "needs_human").length,
          failed: items.filter((i) => i.state === "failed").length,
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

  it.each(["needs_human", "failed"] as const)(
    "keeps an old %s label whatever the range",
    async (state) => {
      items.push({ ...item("t_ask", "builder", 90), state });
      const { container } = open("labels", {});
      await shown(container, "t_ask");
      expect(task(container, "t_old")).toBeTruthy();
      cleanup();
      const narrow = open("labels", { range: "4w" });
      await shown(narrow.container, "t_ask");
      expect(task(narrow.container, "t_old")).toBeNull();
    },
  );

  it("does not say nothing needs you when a failed label is filtered out", async () => {
    items.push({ ...item("t_ask", "trainer"), state: "failed" });
    open("labels", { team: "dev" });
    expect(
      await screen.findByText("Nothing in these filters needs you."),
    ).toBeTruthy();
    expect(screen.queryByText("Nothing needs you.")).toBeNull();
  });

  it.each([{}, { team: "dev" }])(
    "does not say nothing needs you above a list of failed labels (%o)",
    async (query) => {
      items.push({ ...item("t_ask", "builder"), state: "failed" });
      const { container } = open("labels", query);
      await shown(container, "t_ask");
      expect(screen.queryByText(/Nothing .*needs you/)).toBeNull();
    },
  );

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

  it("keeps an old report with an unseen verdict, also once opened", async () => {
    reports.push({
      ...report("rp_verdict", "builder", "Broke the build", 90),
      status: "closed",
    });
    open("reports", { range: "4w" });
    await screen.findByText("Broke the build");
    expect(screen.queryByText("Forgot the changelog")).toBeNull();
    act(() => markSeen("rp_verdict"));
    expect(screen.getByText("Broke the build")).toBeTruthy();
  });

  it("hides reports filed before the chosen range", async () => {
    open("reports", { range: "4w" });
    await screen.findByText("Skipped the tests");
    expect(screen.queryByText("Forgot the changelog")).toBeNull();
  });
});
