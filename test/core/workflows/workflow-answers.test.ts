// What each action answers and what the human reads before a start, as recorded.
import { expect, it } from "vitest";
import { AdvanceOpenRunsCommand } from "../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.command.ts";
import { moveTask } from "../../support/seed-task.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";
import { turns } from "./support/workflow-turns.ts";

const graph = content({
  nodes: [
    { ...agentStep, agent: "$owner" },
    { id: "done", kind: "end", name: "done", result: "success" },
  ],
});

/** Run ids are new each time. */
const steady = (text: string) =>
  text.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "RUN");

it("answers each action and shows a start in full", async () => {
  const w = turns();
  const task = w.task();
  const turn = w.turn({ task });
  const start = { action: "start", graph, budget_usd: 1 };
  const answers: Record<string, string> = {};
  const runs = () => w.store.workflowRuns.ofOwnerTask(task);

  await turn.call({ ...start, budget_usd: 500 });
  const { args } = w.store.approvals.pending()[0] ?? {};
  answers.start = steady(await turn.call(start));
  const run = runs()[0]?.id as string;
  await w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
  answers.finishOwn = await turn.call({ outcome: "done" }, "finish_node");
  answers.cancel = steady(
    await turn.call({ action: "cancel", run, reason: "x" }),
  );

  await turn.call({ ...start, graph: content() });
  const second = runs().find((r) => r.status === "open")?.id as string;
  await w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
  const by = w.store.workflowRuns.attempts(second)[0]?.by;
  const step = by?.kind === "task" ? by.id : "";
  moveTask(w.store.tasks, step, "working");
  const builder = w.turn({ agent: "builder", task: step });
  answers.finishProblems = await builder.call(
    { outcome: "no", outputs: { extra: "x" } },
    "finish_node",
  );
  moveTask(w.store.tasks, step, "failed");
  for (let i = 0; i < 4; i++) {
    await w.features.runs.advanceOpen.execute(new AdvanceOpenRunsCommand());
    const last = w.store.workflowRuns.attempts(second).at(-1);
    if (last?.by?.kind !== "task" || last.state !== "running") continue;
    moveTask(w.store.tasks, last.by.id, "working");
    moveTask(w.store.tasks, last.by.id, "failed");
  }
  const decide = { action: "decide", run: second, node: "a" };
  answers.decide = await turn.call({ ...decide, decision: "end" });

  expect(answers).toMatchInlineSnapshot(`
    {
      "cancel": "The run \`RUN\` is canceled, with its tasks.",
      "decide": "Decided: the run ends at \`a\`. Now end your turn: you are woken when something needs you.",
      "finishOwn": "Stored: your step is over and the run goes on. End your turn: you are woken when something needs you, and at the end.",
      "finishProblems": "it has no outcome no (use one of: done)
    unknown output \`extra\` (none are)",
      "start": "Started the run \`RUN\`. End your turn. You are woken when something needs you, and at the end.",
    }
  `);
  expect(args).toMatchInlineSnapshot(`
    {
      "action": "start",
      "agents": "none",
      "at_most": "$500.00",
      "graph": "graph, starting at a:
      a  [the run's owner]
          "Do it"
          done -> done
      done  [end "done": success]",
      "parameters": {},
      "texts": [
        "step a, instructions:",
        "  Do it",
      ],
      "title": "Review loop",
      "why": "The run may spend $500.00, and with the open runs of this task $500.00, above the approval limit of $10.00.",
    }
  `);
});
