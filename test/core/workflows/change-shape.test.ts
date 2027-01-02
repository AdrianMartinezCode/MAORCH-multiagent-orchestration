import { describe, expect, it } from "vitest";
import { ChangeShapeCommand } from "../../../src/features/workflows/commands/change-shape/change-shape.command.ts";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import {
  by,
  content,
  endRenamed,
  human,
  nesting,
  places,
  refusal,
  told,
  world,
} from "./support/shape-use-cases.ts";

/** A world with the persistent shape `review-loop`. */
function withShape() {
  const made = world();
  const shape = made.define.execute(
    new DefineShapeCommand(by(), content(), "persistent"),
  );
  const nest = (ref: string, name = "outer-flow") =>
    made.define.execute(
      new DefineShapeCommand(by(), nesting(ref, { name }), "persistent"),
    );
  const alter = (draft: unknown, version = 1, ref = "review-loop") =>
    made.change.execute(new ChangeShapeCommand(by(), ref, version, draft));
  return { ...made, shape, nest, alter };
}

describe("changing a shape", () => {
  it("makes the next version", () => {
    const { shapes, shape, alter } = withShape();

    const next = alter(content({ title: "Tighter loop" }));

    expect(next).toMatchObject({ id: shape.id, version: 2 });
    expect(shapes.get(shape.id)?.title).toBe("Tighter loop");
    expect(shapes.get(shape.id, 1)?.title).toBe("Review loop");
  });

  it("refuses a second change made from the same version", () => {
    const { alter } = withShape();
    alter(content({ title: "First" }));

    const problems = refusal(() => alter(content({ title: "Second" })));

    expect(places(problems)).toContain("version");
  });

  it("refuses a new name", () => {
    const { alter } = withShape();

    const problems = refusal(() => alter(content({ name: "other-name" })));

    expect(places(problems)).toContain("name");
  });

  it("refuses a version that breaks a shape nesting it, naming it", () => {
    const { shapes, shape, nest, alter } = withShape();
    nest("review-loop");

    const problems = refusal(() => alter(endRenamed()));

    expect(places(problems)).toContain("graph");
    expect(told(problems)).toContain("outer-flow");
    expect(shapes.get(shape.id)?.version).toBe(1);
  });

  it("refuses a shape made to nest itself", () => {
    const { alter } = withShape();

    const problems = refusal(() =>
      alter(nesting("review-loop", { name: "review-loop" })),
    );

    expect(problems).not.toEqual([]);
  });

  it("refuses a shape made to nest itself through another", () => {
    const { nest, alter } = withShape();
    nest("review-loop");

    const problems = refusal(() =>
      alter(nesting("outer-flow", { name: "review-loop" })),
    );

    expect(problems).not.toEqual([]);
  });

  it("tells why the access rules refuse it", () => {
    const { define, change } = world();
    define.execute(
      new DefineShapeCommand(by(human), content(), "persistent", "project:p1"),
    );

    const problems = refusal(() =>
      change.execute(new ChangeShapeCommand(by(), "review-loop", 1, content())),
    );

    expect(places(problems)).toContain("shape");
    expect(told(problems)).toMatch(/copy it/);
  });
});
