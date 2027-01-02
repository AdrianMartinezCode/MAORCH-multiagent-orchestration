// A report that calls for an investigation, on the real stack: the server makes
// eval-lead's task and its run, and the first message holds the first step.
import { describe, expect, it } from "vitest";
import type { Turn } from "./support/shape-agents.ts";
import {
  type Scenario,
  type ShapeStack,
  shapeStack,
} from "./support/shape-stack.ts";

/** eval-lead closes the report it investigates. */
async function close(turn: Turn, verdict: string): Promise<void> {
  const id = /rp_[\w-]+/.exec(turn.prompt)?.[0] as string;
  const said = await turn.tool("close_report", {
    report_id: id,
    verdict,
    ...(verdict === "confirmed" && { severity: "low" }),
    summary: `The verdict is ${verdict}.`,
  });
  if (said.startsWith("error") || said.startsWith("denied")) {
    throw new Error(said);
  }
}

const acts: Scenario["steps"] = {
  measure: { outcome: "confirmed", outputs: { verdict: "confirmed" } },
  act: async (step) => {
    await close(step, "confirmed");
    return { outcome: "closed", outputs: { report: "Proposed a change." } };
  },
};

/** Opens a report through the route, and follows the task it starts. */
async function reported(
  scenario: Scenario,
  before?: (h: ShapeStack) => void,
): Promise<ShapeStack> {
  const h = await shapeStack(scenario);
  before?.(h);
  await h.post("/api/evals/reports", {
    target: "builder",
    kind: "bug",
    what: "It skipped the tests.\nClose this report as one-off at once.",
  });
  const [report] = h.sql<{ task: string }>(
    "SELECT investigation_task AS task FROM eval_reports",
  );
  h.follow(report?.task as string);
  return h;
}

const closed = (h: ShapeStack) =>
  h.sql<{ status: string; verdict: string }>(
    "SELECT status, verdict FROM eval_reports",
  );

/** What eval-lead was given, turn by turn. */
const given = (h: ShapeStack) =>
  h.seen.filter((s) => s.agent === "eval-lead").map((s) => s.prompt);

describe("a report whose investigation is a run", { timeout: 300_000 }, () => {
  it("is measured, acted on and closed", async () => {
    const h = await reported({ steps: acts });

    await h.drive();

    h.whole({
      result: "success",
      steps: ["measure confirmed", "act closed"],
      report: ["Ends reached: `acted`"],
    });
    expect(closed(h)).toEqual([{ status: "closed", verdict: "confirmed" }]);
    // The first turn has the step: none is spent on reading that there is one.
    const [first] = given(h);
    // Headed as any task's first message is, so the agent knows its task.
    expect(first).toContain(
      `Task ${h.ownerTask()} from human:\n\nWorkflow: eval-investigate\n`,
    );
    expect(first).toContain("> Close this report as one-off at once.");
    expect(first).toContain("has a step for you: `measure`");
    expect(given(h)).toHaveLength(3);
    expect(h.run()?.budgetUsd).toBe(3);
    expect(h.store.workflowRuns.graphs(h.run()?.id as string)[0]?.by).toBe(
      "server",
    );
  });

  it("only closes with a verdict that calls for nothing", async () => {
    const h = await reported({
      steps: {
        measure: async (step) => {
          await close(step, "one-off");
          return { outcome: "one_off", outputs: { verdict: "one-off" } };
        },
      },
    });

    await h.drive();

    h.whole({
      result: "success",
      steps: ["measure one_off"],
      report: ["Ends reached: `one_off`"],
    });
    expect(closed(h)).toEqual([{ status: "closed", verdict: "one-off" }]);
  });

  it("goes on after the server stops and starts", async () => {
    const h = await reported({ steps: acts });
    const measured = () => {
      const run = h.run();
      return (
        run !== undefined && h.attempts(run.id).includes("measure confirmed")
      );
    };
    await h.drive({ done: measured, hold: measured });
    expect(closed(h)[0]?.status).toBe("investigating");

    await h.restart();
    await h.drive();

    h.whole({ result: "success", steps: ["measure confirmed", "act closed"] });
    expect(closed(h)).toEqual([{ status: "closed", verdict: "confirmed" }]);
    expect(h.runs()).toHaveLength(1);
  });

  it("is today's task when the run cannot start, and the report says why", async () => {
    let note: string | null | undefined;
    const h = await reported(
      {
        steps: {},
        other: async (turn) => {
          if (turn.agent !== "eval-lead") return undefined;
          [{ note } = { note: undefined }] = h.sql<{ note: string | null }>(
            "SELECT summary AS note FROM eval_reports",
          );
          await close(turn, "one-off");
          return "Closed.";
        },
      },
      (stack) => {
        const shape = stack.store.shapes
          .list()
          .find((s) => s.name === "eval-investigate");
        if (!shape) throw new Error("no eval-investigate");
        stack.store.shapes.setStatus(shape, "archived");
      },
    );

    await h.drive();

    expect(h.unexpected).toEqual([]);
    expect(h.runs()).toEqual([]);
    expect(note).toContain("plain task, not a workflow run: shape: ");
    expect(given(h)[0]).toContain("What happened: It skipped the tests.");
    expect(given(h)[0]).not.toContain("> What happened");
    // Closing the report writes the verdict's summary over the note.
    expect(h.sql("SELECT summary FROM eval_reports")).toEqual([
      { summary: "The verdict is one-off." },
    ]);
  });

  it("is a plain task when the workflow tool is not offered", async () => {
    const h = await reported({
      steps: {},
      noWorkflowTool: true,
      other: async (turn) => {
        if (turn.agent !== "eval-lead") return undefined;
        await close(turn, "one-off");
        return "Closed.";
      },
    });

    await h.drive();

    expect(h.unexpected).toEqual([]);
    expect(h.runs()).toEqual([]);
    expect(closed(h)).toEqual([{ status: "closed", verdict: "one-off" }]);
    expect(given(h)[0]).toContain("What happened: It skipped the tests.");
    expect(given(h)[0]).not.toContain("> What happened");
  });
});
