import { describe, expect, it } from "vitest";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { PersistShapeCommand } from "../../../src/features/workflows/commands/persist-shape/persist-shape.command.ts";
import {
  builder,
  by,
  content,
  human,
  nesting,
  places,
  refusal,
  told,
  world,
} from "./support/shape-use-cases.ts";
import { persistent } from "./support/shapes.ts";

/** A world with an ephemeral shape drawn from `draft`. */
function drawn(draft: unknown = content(), made = world()) {
  const shape = made.define.execute(new DefineShapeCommand(by(), draft));
  return { ...made, shape };
}

describe("making a shape persistent", () => {
  it("makes a new persistent shape and leaves the ephemeral one", () => {
    const { shapes, shape, persist } = drawn();

    const kept = persist.execute(new PersistShapeCommand(by(), shape.id));

    expect(kept.id).not.toBe(shape.id);
    expect(kept).toMatchObject({
      name: "review-loop",
      scope: "project:p1",
      lifetime: "persistent",
      status: "active",
      madeFrom: { id: shape.id, version: 1 },
    });
    expect(shapes.get(shape.id)).toMatchObject({ lifetime: "ephemeral" });
  });

  it("takes another name and scope", () => {
    const { shape, persist } = drawn();

    const kept = persist.execute(
      new PersistShapeCommand(by(human), shape.id, "kept-loop", "global"),
    );

    expect(kept).toMatchObject({ name: "kept-loop", scope: "global" });
  });

  it("refuses a name taken in the scope", () => {
    const { shapes, shape, persist } = drawn();
    shapes.add(persistent({ scope: "project:p1" }));

    const problems = refusal(() =>
      persist.execute(new PersistShapeCommand(by(), shape.id)),
    );

    expect(places(problems)).toContain("name");
  });

  it("checks the graph again", () => {
    const made = world();
    const inner = persistent();
    made.shapes.add(inner);
    const { shape, persist } = drawn(nesting("review-loop"), made);
    made.shapes.setStatus(inner, "archived");

    const problems = refusal(() =>
      persist.execute(new PersistShapeCommand(by(), shape.id)),
    );

    expect(places(problems)).toContain("node n");
  });

  it("refuses a shape that nests an ephemeral one", () => {
    const first = drawn();
    const { shape, persist } = drawn(nesting(first.shape.id), first);

    const problems = refusal(() =>
      persist.execute(new PersistShapeCommand(by(), shape.id)),
    );

    expect(places(problems)).toContain("shape");
    expect(told(problems)).toMatch(/ephemeral/);
  });

  it("refuses a tainted agent", () => {
    const { shape, persist } = drawn();

    const problems = refusal(() =>
      persist.execute(new PersistShapeCommand(by(builder, true), shape.id)),
    );

    expect(places(problems)).toContain("shape");
    expect(told(problems)).toMatch(/tainted/i);
  });
});
