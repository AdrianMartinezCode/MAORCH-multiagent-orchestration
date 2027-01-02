// `dev-change` on the real stack, as `lead` runs it.
import { expect, it } from "vitest";
import { shapeStack } from "./support/shape-stack.ts";

const steps = {
  spec: { outcome: "written", outputs: { spec: "docs/spec.md" } },
  build: { outcome: "built" },
  review: { outcome: "pass" },
};
const start = {
  shape: "dev-change",
  parameters: { request: "Add the flag." },
  budget_usd: 8,
};

it("dev-change: the caller approves with a text, which the build gets", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({ steps });
  h.start("lead", start, "external:term");
  await h.drive({ caller: ["approve — Name the flag --dry-run."] });
  h.whole({
    result: "success",
    steps: ["spec written", "approve approve", "build built", "review pass"],
    report: ["Ends reached: `reviewed`"],
  });
  const build = h.seen.find((s) =>
    s.prompt.includes("step of this workflow: `build`"),
  );
  expect(build?.prompt).toContain("> Name the flag --dry-run.");
});

it("dev-change: never approved, ends as not_approved with the last words", {
  timeout: 300_000,
}, async () => {
  const h = await shapeStack({ steps });
  h.start("lead", start);
  const asked = await h.drive({
    replies: ["one", "two", "three", "four"].map((text) => ({
      choices: ["change"],
      text: `No: ${text}.`,
    })),
  });
  expect(asked).toHaveLength(4);
  h.whole({
    result: h.run()?.result as string,
    steps: Array(4).fill(["spec written", "approve change"]).flat(),
    report: ["`not_approved`", "No: four."],
  });
  expect(h.run()?.result).not.toBe("success");
});
