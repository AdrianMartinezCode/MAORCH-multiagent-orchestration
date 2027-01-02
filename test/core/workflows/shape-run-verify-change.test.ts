// `verify-change` on the real stack, as `lead` runs it.
import { expect, it } from "vitest";
import { type Finish, shapeStack } from "./support/shape-stack.ts";

const made: Finish = { outcome: "made" };
const pass: Finish = { outcome: "pass" };
const fail: Finish = { outcome: "fail" };
const parameters = { request: "Add the flag.", criteria: "It is there." };
const start = { shape: "verify-change", parameters, budget_usd: 8 };
const red = ["make made", "run_checks fail"];

it("verify-change: the checks fail twice and pass, then two reviews", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({
    steps: { make: made, run_checks: [fail, fail, pass], review: pass },
  });
  h.start("lead", {
    ...start,
    parameters: { ...parameters, reviews: ["correctness", "safety"] },
  });
  await h.drive();
  h.whole({
    result: "success",
    // One execution for each review of the list.
    steps: [
      ...red,
      ...red,
      "make made",
      "run_checks pass",
      "review pass",
      "review pass",
    ],
    report: ["Ends reached: `passed`"],
  });
  const reviews = h.seen.filter((s) => s.agent === "reviewer");
  expect(reviews.map((s) => /## Item \d of \d/.exec(s.prompt)?.[0])).toEqual([
    "## Item 1 of 2",
    "## Item 2 of 2",
  ]);
});

it("verify-change: a check that could not run is decided by the owner", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      make: made,
      run_checks: { outcome: "not_checked" },
      unchecked: { outcome: "accept" },
      review: pass,
    },
  });
  h.start("lead", start);
  await h.drive();
  h.whole({
    result: "success",
    steps: [
      "make made",
      "run_checks not_checked",
      "unchecked accept",
      "review pass",
    ],
    report: ["Ends reached: `passed`"],
  });
});

it("verify-change: three failed rounds, then the human accepts", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({ steps: { make: made, run_checks: fail } });
  h.start("lead", start);
  const asked = await h.drive({ replies: [{ choices: ["accept"] }] });
  expect(asked).toHaveLength(1);
  h.whole({
    result: h.run()?.result as string,
    steps: [...red, ...red, ...red, "decide accept"],
    report: ["Ends reached: `accepted`"],
  });
});
