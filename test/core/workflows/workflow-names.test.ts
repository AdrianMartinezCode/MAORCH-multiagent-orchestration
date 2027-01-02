// Every call that the engine's messages, the briefs and the default shapes show
// is read by the tool's own reader.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toTaskAction } from "../../../src/core/engine/task-tools/task-action.ts";
import { FINISH_NODE_TOOL } from "../../../src/features/workflows/adapters/in/turn/finish-node.tool.ts";
import { readWorkflowCall } from "../../../src/features/workflows/adapters/in/turn/workflow.args.ts";
import { howToEnd } from "../../../src/features/workflows/domain/model/node-brief.ts";
import {
  droppedMessage,
  type Held,
  type HeldReason,
  heldMessage,
  ownerReminder,
  usedUpMessage,
} from "../../../src/features/workflows/domain/model/owner-messages.ts";

const ref = { workflow: "Review loop", run: "r1" };

const reasons: readonly HeldReason[] = [
  { kind: "edge", on: "done", outputs: { report: "text" } },
  { kind: "no-outcome", lastWords: "bye" },
  { kind: "missing-input", inputs: ["x"] },
  { kind: "question", question: "which?" },
  { kind: "canceled" },
  { kind: "dismissed" },
  { kind: "approval", rule: "r", why: "w" },
  { kind: "refused", rule: "r", why: "w" },
  { kind: "unclear-answer", answer: "maybe" },
];

const held = (reason: HeldReason, item?: Held["item"]): string =>
  heldMessage({
    ...ref,
    step: "a",
    task: "t_1",
    takeable: ["done"],
    needs: [],
    reason,
    ...(item && { item }),
  });

const defaults = new URL(
  "../../../src/features/workflows/defaults/",
  import.meta.url,
);

const texts = (): string[] => [
  ...reasons.flatMap((r) => [held(r), held(r, { number: 2, of: 3 })]),
  usedUpMessage({ ...ref, limit: "budget", spentUsd: 1, budgetUsd: 2 }),
  usedUpMessage({ ...ref, limit: "hours", hours: 2 }),
  ownerReminder(ref, [
    { step: "a", kind: "decision", item: 2 },
    { step: "b", kind: "step" },
    { step: "c", kind: "answer", task: "t_2" },
  ]),
  droppedMessage(ref, [{ at: "j", arrivedFrom: ["a"], turnedAway: ["b"] }]),
  howToEnd({ outcomes: ["done"], outputs: [] }),
  ...readdirSync(defaults, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => readFileSync(`${f.parentPath}/${f.name}`, "utf8")),
];

/** The arguments of one shown call: `key: value` pairs, each in backticks. */
const argsOf = (shown: string): Record<string, unknown> =>
  Object.fromEntries(
    [...shown.matchAll(/`(\w+): ([^`]*)`/g)].map(([, key, value]) => [
      key,
      JSON.parse(value as string),
    ]),
  );

/** The calls of `workflow` in a text; a `decide` once for each choice below it. */
function calls(text: string): Record<string, unknown>[] {
  const shown = text.matchAll(/`workflow` \(([^)]*)\)/g);
  return [...shown].flatMap(([, inside]) => {
    const args = argsOf(inside as string);
    // A revision is named with its run; the owner says what changes and why.
    if (args.action === "revise") {
      return [{ ...args, budget_usd: 2, reason: "x" }];
    }
    if (args.action !== "decide") return [args];
    const choices = [...text.matchAll(/`decision: "(\w+)"`/g)].map(
      ([, decision]) => ({
        ...args,
        decision,
        ...(decision === "take" && { on: "done" }),
      }),
    );
    // A reminder names the step only: the choices were in the message before.
    return choices.length > 0 ? choices : [{ ...args, decision: "end" }];
  });
}

describe("the calls that texts show", () => {
  const all = texts();

  it("reads every call of `workflow`", () => {
    const found = all.flatMap(calls);
    expect(new Set(found.map((c) => c.action))).toEqual(
      new Set(["decide", "cancel", "status", "revise"]),
    );
    for (const call of found) {
      expect(readWorkflowCall(call)).toHaveProperty("call");
    }
  });

  it("reads every call of `finish_node`", () => {
    const shown = all.filter((t) => t.includes("`finish_node`"));
    expect(shown.length).toBeGreaterThan(0);
    const item = { outcome: "done", item: 2 };
    for (const args of [{ outcome: "done" }, item]) {
      const read = FINISH_NODE_TOOL.toAction({
        id: "c",
        name: "finish_node",
        args,
      });
      expect(read).toHaveProperty("action");
    }
  });

  it("names the task of every `reply_task` of a message", () => {
    const ids = all.flatMap((t) =>
      [...t.matchAll(/`reply_task`(?: on task `([^`]+)`)/g)].map((m) => m[1]),
    );
    expect(ids.length).toBeGreaterThan(0);
    for (const task_id of ids) {
      const read = toTaskAction({
        id: "c",
        name: "reply_task",
        args: { task_id, message: "yes" },
      });
      expect(read).toHaveProperty("action");
    }
  });
});
