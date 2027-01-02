// The default `bug-hunt` and the shape that its node `packages` nests.
import { describe, expect, it } from "vitest";
import { FsDefaultShapeReader } from "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";

const drafts = new FsDefaultShapeReader()
  .all()
  .flatMap((f) => ("draft" in f ? [f.draft] : []));

const graphOf = (name: string) => drafts.find((d) => d.name === name)?.graph;

/** The names of the outputs that the node `packages` of bug-hunt declares. */
function declared(): readonly string[] {
  const node = graphOf("bug-hunt")?.nodes.find((n) => n.id === "packages");
  return node?.kind === "workflow"
    ? (node.outputs ?? []).map((o) => o.name)
    : [];
}

describe("the default bug-hunt", () => {
  it("declares branch, repair_branch and bugs on packages", () => {
    expect(declared()).toEqual(
      expect.arrayContaining(["branch", "repair_branch", "bugs"]),
    );
  });

  it.each(["passed", "parked", "returned"])(
    "gets every output of packages from the end %s of bug-hunt-package",
    (name) => {
      const end = graphOf("bug-hunt-package")?.nodes.find(
        (n) => n.kind === "end" && n.name === name,
      );
      expect(end).toBeDefined();
      const given = end?.kind === "end" ? (end.outputs ?? []) : [];

      expect(declared()).not.toEqual([]);
      expect(given.map((o) => o.name)).toEqual(
        expect.arrayContaining([...declared()]),
      );
    },
  );

  it("has no other end of bug-hunt-package", () => {
    const ends = (graphOf("bug-hunt-package")?.nodes ?? []).flatMap((n) =>
      n.kind === "end" ? [n.name] : [],
    );

    expect(ends.sort()).toEqual(["parked", "passed", "returned"]);
  });

  it("goes back from merge to packages at most 4 times", () => {
    const loop = graphOf("bug-hunt")?.edges.find(
      (e) => e.from === "merge" && e.to === "packages" && e.on === "next",
    );

    expect(loop?.maxTimes).toBe(4);
  });
});
