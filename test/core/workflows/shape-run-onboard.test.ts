// `onboard-repo` on the real stack, as `onboarding-lead` runs it: both human
// steps, each first asking for a change.
import { expect, it } from "vitest";
import { shapeStack } from "./support/shape-stack.ts";

it("onboard-repo: a change asked for at each human step, then approved", {
  timeout: 60_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      prepare: {
        outcome: "ready",
        outputs: { questions: ["How is it built?", "How is it tested?"] },
      },
      explore: { outcome: "mapped" },
      research: { outcome: "profiled" },
      draft: { outcome: "drafted" },
      challenge: { outcome: "judged" },
      propose: { outcome: "proposed", outputs: { proposal: "Two agents." } },
      build: { outcome: "built", outputs: { commit: "abc123" } },
      check_files: { outcome: "approve" },
      land: { outcome: "onboarded", outputs: { report: "Landed." } },
    },
  });
  h.start("onboarding-lead", {
    shape: "onboard-repo",
    parameters: { request: "Onboard the repo at ~/other." },
    // Below the approval limit: the shape's own 25 has the start ask the human.
    budget_usd: 9,
  });
  const asked = await h.drive({
    replies: [
      { choices: ["modify"], text: "Only one agent." },
      { choices: ["evaluate_later"] },
      { choices: ["change"], text: "Shorter prompt." },
      { choices: ["approve"] },
    ],
    waitMs: 40_000,
  });
  expect(asked).toHaveLength(4);
  expect(asked[1]).toContain("This is round 2.");
  h.whole({
    result: "success",
    steps: [
      "prepare ready",
      "explore mapped",
      "explore mapped",
      "research profiled",
      "draft drafted",
      "challenge judged",
      "propose proposed",
      "approval modify",
      "propose proposed",
      "approval evaluate_later",
      "build built",
      "check_files change",
      "build built",
      "check_files approve",
      "land onboarded",
    ],
    report: ["Ends reached: `onboarded`", "> Landed."],
  });
});
