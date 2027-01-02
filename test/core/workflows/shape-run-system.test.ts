// `server-health`, `eval-review` and `eval-investigate` on the real stack, as
// `ops` and `eval-lead` run them.
import { it } from "vitest";
import { type Finish, shapeStack } from "./support/shape-stack.ts";

it("server-health: a check that asks the human, then acts", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      check: {
        outcome: "act",
        outputs: { actions: "Cancel one task.", autonomous: false },
      },
      act: { outcome: "done", outputs: { done: "Canceled it." } },
    },
  });
  h.start("ops", {
    shape: "server-health",
    parameters: { symptom: "A task is stuck." },
    budget_usd: 5,
  });
  await h.drive({ replies: [{ choices: ["confirm"] }] });
  h.whole({
    result: "success",
    steps: ["check act", "confirm confirm", "act done"],
    report: ["Ends reached: `acted`", "> Canceled it."],
  });
});

const kept: Finish = { outcome: "kept" };

it("eval-review: two targets, proposals and the last look", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      pick: {
        outcome: "picked",
        outputs: { targets: ["builder", "reviewer"] },
      },
      error_analysis: { outcome: "labelled" },
      findings: kept,
      cases: { outcome: "written" },
      propose: { outcome: "proposed" },
      confirm: { outcome: "checked", outputs: { report: "All stored." } },
    },
  });
  h.start("eval-lead", {
    shape: "eval-review",
    parameters: { target: "the dev team" },
    budget_usd: 8,
  });
  await h.drive();
  h.whole({
    result: "success",
    steps: [
      "pick picked",
      "error_analysis labelled",
      "error_analysis labelled",
      "findings kept",
      "cases written",
      "propose proposed",
      "confirm checked",
    ],
    report: ["Ends reached: `reviewed`", "> All stored."],
  });
});

it("eval-investigate: a confirmed report is acted on", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      measure: { outcome: "confirmed", outputs: { verdict: "confirmed" } },
      act: { outcome: "closed", outputs: { report: "Proposed a change." } },
    },
  });
  h.start("eval-lead", {
    shape: "eval-investigate",
    parameters: { report: "It skipped the tests.", target: "builder" },
    budget_usd: 3,
  });
  await h.drive();
  h.whole({
    result: "success",
    steps: ["measure confirmed", "act closed"],
    report: ["Ends reached: `acted`", "> Proposed a change."],
  });
});
