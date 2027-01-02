// `quick-change` on the real stack, as `lead` runs it.
import { it } from "vitest";
import { shapeStack } from "./support/shape-stack.ts";

it("quick-change: a review finds something, and the fix", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({
    steps: {
      build: { outcome: "built" },
      review: [{ outcome: "findings" }, { outcome: "pass" }],
      fix: { outcome: "fixed" },
    },
  });
  h.start("lead", {
    shape: "quick-change",
    parameters: { request: "Add the flag." },
    budget_usd: 5,
  });
  await h.drive();
  h.whole({
    result: "success",
    steps: ["build built", "review findings", "fix fixed", "review pass"],
    report: ["Ends reached: `reviewed`", "`fix_evidence`:\n> x"],
  });
});
