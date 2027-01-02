// What `merge` of `bug-hunt` is told about the items that `packages` passes on
// as parameters of `bug-hunt-package`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const defaults = join(
  import.meta.dirname,
  "../../../src/features/workflows/defaults",
);

it("says that every value of a package is text, a decision number too", () => {
  const { shape } = JSON.parse(
    readFileSync(join(defaults, "bug-hunt-package.json"), "utf8"),
  ) as { shape: { parameters: { name: string; type: string }[] } };
  expect(shape.parameters.find((p) => p.name === "decision_number")?.type).toBe(
    "text",
  );

  expect(readFileSync(join(defaults, "bug-hunt/merge.md"), "utf8")).toContain(
    "Every value is text, `decision_number` too",
  );
});
