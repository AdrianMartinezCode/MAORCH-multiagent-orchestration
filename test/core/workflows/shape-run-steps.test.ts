// The seven `step-…` shapes on the real stack, as `lead` runs them.
import { it } from "vitest";
import { type Finish, shapeStack } from "./support/shape-stack.ts";

type Row = {
  shape: string;
  node: string;
  finish: Finish;
  parameters: Record<string, unknown>;
  end: string;
};

const branch = { request: "Look at it.", branch: "claude/x" };
const ROWS: Row[] = [
  {
    shape: "step-scout",
    node: "scout",
    finish: { outcome: "mapped" },
    parameters: { question: "Where is the queue?" },
    end: "done",
  },
  {
    shape: "step-research",
    node: "research",
    finish: { outcome: "answered" },
    parameters: { question: "Which library?", why: "To pick one." },
    end: "done",
  },
  {
    shape: "step-spec",
    node: "spec",
    finish: { outcome: "written" },
    parameters: { request: "Add the flag." },
    end: "done",
  },
  {
    shape: "step-build",
    node: "build",
    finish: { outcome: "built" },
    parameters: { request: "Add the flag." },
    end: "done",
  },
  {
    shape: "step-review",
    node: "review",
    finish: { outcome: "pass" },
    parameters: branch,
    end: "passed",
  },
  {
    shape: "step-debug",
    node: "debug",
    finish: { outcome: "not_fixed" },
    parameters: { symptom: "It crashes." },
    end: "not_fixed",
  },
  {
    shape: "step-ui-check",
    node: "ui_check",
    finish: { outcome: "pass" },
    parameters: { branch: "claude/x", shows: "The list.", screens: "/tasks" },
    end: "passed",
  },
];

it.each(ROWS)(
  "$shape runs its one step and reports",
  {
    timeout: 300_000,
  },
  async ({ shape, node, finish, parameters, end }) => {
    const h = await shapeStack({ steps: { [node]: finish } });
    h.start("lead", { shape, parameters, budget_usd: 3 });
    await h.drive();
    h.whole({
      result: h.run()?.result as string,
      steps: [`${node} ${finish.outcome}`],
      report: [`Ends reached: \`${end}\``],
    });
  },
);
