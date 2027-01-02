// A run begun outside a task, on the real stack: the weekly schedule of
// `eval-lead`, and a person who writes to `ops`.
import { expect, it } from "vitest";
import { enqueue } from "../../support/messages.ts";
import {
  type Finish,
  type ShapeStack,
  shapeStack,
} from "./support/shape-stack.ts";

const SLOW = { timeout: 90_000 };
const ENDED = "which was opened from this conversation";

const health = {
  check: {
    outcome: "act",
    outputs: { actions: "Cancel one task.", autonomous: true },
  },
  act: { outcome: "done", outputs: { done: "Canceled it." } },
};

const startHealth = (budget_usd = 5) => ({
  action: "start",
  shape: "server-health",
  parameters: { symptom: "A task is stuck." },
  budget_usd,
});

const write = (h: ShapeStack, from: string, to: string, body: string) =>
  enqueue(h.store, {
    thread: "chat-1",
    from: from as "human",
    to,
    kind: "tell",
    body,
    hops: 0,
  });

const opened = (h: ShapeStack) =>
  h.store.tasks.openedFrom(
    h.sql<{ thread: string }>(
      "SELECT reply_thread AS thread FROM tasks WHERE reply_thread IS NOT NULL LIMIT 1",
    )[0]?.thread ?? "chat-1",
  );

it(
  "the weekly schedule runs eval-review and hears its result",
  SLOW,
  async () => {
    const kept: Finish = { outcome: "kept" };
    const answers: string[] = [];
    const told: string[] = [];
    const h: ShapeStack = await shapeStack({
      steps: {
        pick: { outcome: "picked", outputs: { targets: ["builder"] } },
        error_analysis: { outcome: "labelled" },
        findings: kept,
        cases: { outcome: "written" },
        propose: { outcome: "proposed" },
        confirm: { outcome: "checked", outputs: { report: "All stored." } },
      },
      other: async ({ agent, prompt, tool }) => {
        if (prompt.includes(ENDED)) {
          told.push(prompt);
          return "The weekly review is done.";
        }
        if (agent !== "eval-lead") return "Nothing to do.";
        if (!prompt.includes("Start the shape eval-review")) return "Noted.";
        const answer = await tool("workflow", {
          action: "start",
          shape: "eval-review",
          parameters: { target: "the dev team" },
          budget_usd: 8,
        });
        answers.push(answer);
        const id = /Opened the task `(t_\w+)`/.exec(answer)?.[1];
        if (id) h.follow(id);
        return "It has started.";
      },
    });

    const now = Date.now();
    h.fireSchedules(new Date(now));
    h.fireSchedules(new Date(now + 15 * 86_400_000));
    await h.drive({ done: () => told.length > 0 });

    expect(answers).toHaveLength(1);
    expect(answers[0]).toContain("told in this conversation when it ends");
    h.whole({
      result: "success",
      steps: [
        "pick picked",
        "error_analysis labelled",
        "findings kept",
        "cases written",
        "propose proposed",
        "confirm checked",
      ],
      report: ["> All stored."],
    });
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("completed:");
    const [task] = opened(h);
    expect(task).toMatchObject({
      agent: "eval-lead",
      requestedBy: "human",
      budgetUsd: 10,
      state: "completed",
    });
    expect(task?.input).toContain("> Start the shape eval-review");
  },
);

it(
  "a person asks ops, whose turn fails after the start and runs again",
  SLOW,
  async () => {
    const answers: string[] = [];
    const told: string[] = [];
    const h: ShapeStack = await shapeStack({
      steps: health,
      other: async ({ prompt, tool }) => {
        if (prompt.includes(ENDED)) {
          told.push(prompt);
          return "Healthy again.";
        }
        const answer = await tool("workflow", startHealth());
        answers.push(answer);
        const id = /Opened the task `(t_\w+)`/.exec(answer)?.[1];
        if (id) h.follow(id);
        if (answers.length === 1) throw new Error("the turn is cut");
        return "It has started.";
      },
    });

    write(h, "human", "ops", "A task is stuck, run server-health.");
    await h.drive({ done: () => told.length > 0 && answers.length > 1 });

    expect(answers[1]).toContain("this message already opened the task");
    expect(opened(h)).toHaveLength(1);
    expect(h.runs()).toHaveLength(1);
    expect(h.run()?.status).toBe("ended");
    expect(told).toHaveLength(1);
  },
);

it(
  "refuses an agent, an outside caller and a bad start; opens no task",
  SLOW,
  async () => {
    const answers: string[] = [];
    const h = await shapeStack({
      steps: {},
      other: async ({ prompt, tool }) => {
        const answer = await tool(
          "workflow",
          startHealth(prompt.includes("BAD") ? -1 : 5),
        );
        answers.push(answer);
        return "Not started.";
      },
    });

    write(h, "lead", "ops", "From an agent.");
    await h.drive({ done: () => answers.length === 1 });
    write(h, "external:term", "ops", "From outside.");
    await h.drive({ done: () => answers.length === 2 });
    write(h, "human", "ops", "BAD budget.");
    await h.drive({ done: () => answers.length === 3 });

    expect(answers[0]).toContain("this one answers `lead`");
    expect(answers[1]).toContain("this one answers `external:term`");
    expect(answers[2]).toContain("budget");
    expect(h.tasks()).toEqual([]);
    expect(h.sql("SELECT id FROM workflow_runs")).toEqual([]);
  },
);

it(
  "waits for an approval without a task, and starts when granted, tainted",
  SLOW,
  async () => {
    const answers: string[] = [];
    const told: string[] = [];
    const h: ShapeStack = await shapeStack({
      steps: health,
      other: async ({ prompt, tool }) => {
        if (prompt.includes(ENDED)) {
          told.push(prompt);
          return "Done.";
        }
        if (prompt.includes("web hook")) return "Noted.";
        const answer = await tool("workflow", startHealth(12));
        answers.push(answer);
        const id = /Opened the task `(t_\w+)`/.exec(answer)?.[1];
        if (id) h.follow(id);
        return "Ok.";
      },
    });
    const pending = () =>
      h.sql<{ id: string }>(
        "SELECT id FROM approvals WHERE status = 'pending'",
      );

    write(h, "source:github", "ops", "web hook");
    write(h, "human", "ops", "Run server-health with 12 dollars.");
    await h.drive({ done: () => pending().length > 0 });
    expect(h.tasks()).toEqual([]);
    expect(h.sql("SELECT id FROM workflow_runs")).toEqual([]);

    await h.post(`/api/approvals/${pending()[0]?.id}`, { approve: true });
    await h.drive({ done: () => told.length > 0 });

    const [task] = opened(h);
    expect(task?.tainted).toBe(true);
    expect(task?.input).toContain("> Run server-health with 12 dollars.");
    expect(opened(h)).toHaveLength(1);
  },
);
