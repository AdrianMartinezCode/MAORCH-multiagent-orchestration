// What goes wrong in a run on the real stack: agents and owners that do not do
// their part, a restart and a cancel in the middle.
import { expect, it } from "vitest";
import type { Turn } from "./support/shape-agents.ts";
import { type Finish, shapeStack } from "./support/shape-stack.ts";

const built: Finish = { outcome: "built" };
const build = {
  shape: "step-build",
  parameters: { request: "Add the flag." },
  budget_usd: 5,
};

/** The owner decides on the held step that `prompt` names. */
function decide({ prompt, tool }: Turn, decision: string) {
  const [, run] = /`run: "([^"]+)"`/.exec(prompt) ?? [];
  const [, node] = /`node: "([^"]+)"`/.exec(prompt) ?? [];
  return tool("workflow", { action: "decide", run, node, decision });
}

it("no finish_node: reminded once, then held, and the owner tries again", {
  timeout: 300_000,
}, async () => {
  const words = async () => "I did it.";
  const held: string[] = [];
  const h = await shapeStack({
    steps: { build: [words, words, built] },
    other: async (turn) => {
      if (!turn.prompt.includes("is held")) return undefined;
      held.push(turn.prompt);
      return decide(turn, "again");
    },
  });
  h.start("lead", build);
  await h.drive();

  expect(held).toHaveLength(1);
  expect(held[0]).toContain("ended without `finish_node`, also after");
  expect(held[0]).toContain("> I did it.");
  // The first task: one reminder and no try on its own. The second is `again`.
  const builder = h.seen.filter((s) => s.agent === "builder");
  expect(builder.map((s) => s.prompt.includes("Your turn ended"))).toEqual([
    false,
    true,
    false,
  ]);
  h.whole({
    result: "success",
    steps: ["build -", "build built"],
    report: ["Ends reached: `done`"],
    notCompleted: ["builder canceled"],
  });
});

it("a turn that fails is run again", { timeout: 300_000 }, async () => {
  let turns = 0;
  const h = await shapeStack({
    steps: {
      build: async () => {
        if (++turns === 1) throw new Error("the model is overloaded");
        return built;
      },
    },
  });
  h.start("lead", build);
  await h.drive();

  expect(turns).toBe(2);
  h.whole({ result: "success", steps: ["build built"] });
});

it("a turn that fails every time ends the task, and the owner decides", {
  timeout: 300_000,
}, async () => {
  let failing = true;
  const held: string[] = [];
  const h = await shapeStack({
    steps: {
      build: async () => {
        if (failing) throw new Error("the model is overloaded");
        return built;
      },
    },
    other: async (turn) => {
      if (!turn.prompt.includes("is held")) return undefined;
      held.push(turn.prompt);
      failing = false;
      return decide(turn, "again");
    },
  });
  h.start("lead", build);
  await h.drive();

  expect(held).toHaveLength(1);
  expect(held[0]).toContain("> the model is overloaded");
  h.whole({
    result: "success",
    steps: ["build -", "build -", "build built"],
    notCompleted: ["builder failed", "builder failed"],
  });
});

it("a step's question reaches the owner, whose answer it gets", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      build: async ({ tool }) =>
        tool("update_task", {
          state: "input-required",
          message: "Which name has the flag?",
        }),
    },
    other: async ({ agent, prompt, tool }) => {
      if (agent === "lead" && prompt.includes("asks a question")) {
        const [, task_id] = /`reply_task` on task `([^`]+)`/.exec(prompt) ?? [];
        return tool("reply_task", { task_id, message: "Call it --dry-run." });
      }
      if (agent === "builder" && prompt.includes("Call it --dry-run.")) {
        return tool("finish_node", {
          outcome: "built",
          outputs: { branch: "claude/x", done: "x", evidence: "x" },
        });
      }
      return undefined;
    },
  });
  h.start("lead", build);
  await h.drive();

  h.whole({
    result: "success",
    steps: ["build built"],
    report: ["> claude/x"],
  });
});

it("an owner that says nothing: one reminder, then the run is stopped", {
  timeout: 300_000,
}, async () => {
  const owner: string[] = [];
  const h = await shapeStack({
    steps: {
      make: { outcome: "made" },
      run_checks: { outcome: "not_checked" },
      unchecked: async ({ prompt }) => {
        owner.push(prompt);
        return "Noted.";
      },
    },
    other: async ({ prompt }) => {
      if (!prompt.includes("This is the only reminder")) return undefined;
      owner.push(prompt);
      return "Noted.";
    },
  });
  h.start("lead", {
    shape: "verify-change",
    parameters: { request: "Add the flag.", criteria: "It is there." },
    budget_usd: 5,
  });
  await h.drive();

  expect(owner).toHaveLength(2);
  expect(owner[1]).toContain("it waits for you");
  h.whole({
    status: "ended",
    result: "stopped",
    steps: ["make made", "run_checks not_checked", "unchecked -"],
  });
});

it("goes on after the stack is closed and opened in the middle of a run", {
  timeout: 300_000,
}, async () => {
  let stop = false;
  const h = await shapeStack({
    steps: {
      build: async ({ tool }) => {
        await tool("finish_node", {
          outcome: "built",
          outputs: { branch: "claude/x", done: "x", evidence: "x" },
        });
        stop = true;
        return "Done.";
      },
      review: { outcome: "pass" },
    },
  });
  h.start("lead", {
    shape: "quick-change",
    parameters: { request: "Add the flag." },
    budget_usd: 5,
  });
  await h.drive({ hold: () => stop, done: () => stop });
  expect(h.run()?.status).toBe("open");
  expect(h.seen.map((s) => s.agent)).toEqual(["lead", "builder"]);

  await h.restart();
  await h.drive();

  h.whole({
    result: "success",
    steps: ["build built", "review pass"],
    report: ["> claude/x"],
  });
});

it("the caller cancels the owner's task while two nested runs work", {
  timeout: 300_000,
}, async () => {
  let working = 0;
  const h = await shapeStack({
    steps: {
      scope: { outcome: "packages" },
      merge: {
        outcome: "next",
        outputs: {
          packages: ["alpha", "beta"].map((name) => ({
            bugs: `bug ${name}`,
            branch: `claude/${name}`,
            start: "main",
          })),
        },
      },
      // Both fixes are under way, and neither is done.
      fix: async () => {
        working += 1;
        return "Working.";
      },
    },
  });
  const task = h.start(
    "bughunt-lead",
    {
      shape: "bug-hunt",
      parameters: { request: "Go on with the hunt in /tmp/hunt." },
      budget_usd: 9,
    },
    "external:term",
  );
  await h.drive({ hold: () => working === 2, done: () => working === 2 });
  expect(h.runs().map((r) => r.status)).toEqual(["open", "open", "open"]);

  expect(await h.outside("cancel_task", { task_id: task })).toContain(
    '"state":"canceled"',
  );
  await h.drive({
    done: () => h.runs().every((r) => r.status !== "open"),
  });

  expect(h.unexpected).toEqual([]);
  expect(h.runs().map((r) => r.status)).toEqual([
    "canceled",
    "canceled",
    "canceled",
  ]);
  expect(h.tasks().map((t) => `${t.agent} ${t.state}`)).toEqual([
    "bughunt-lead canceled",
    "builder canceled",
    "builder canceled",
  ]);
  expect(h.reports).toEqual([]);
  expect(
    h.sql("SELECT question FROM questions WHERE status = 'pending'"),
  ).toEqual([]);
});
