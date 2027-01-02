import { describe, expect, it } from "vitest";
import { ArchiveShapeCommand } from "../../../src/features/workflows/commands/archive-shape/archive-shape.command.ts";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import {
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

/** A world where `outer-flow` nests `review-loop`. */
function nested() {
  const made = world();
  const inner = made.define.execute(
    new DefineShapeCommand(by(), content(), "persistent"),
  );
  const outer = made.define.execute(
    new DefineShapeCommand(by(), nesting("review-loop"), "persistent"),
  );
  // Both are of the project `p1`, so the human, who has none, names them by id.
  const put = (ref: string, restore = false) =>
    made.archive.execute(new ArchiveShapeCommand(by(human), ref, restore));
  return { ...made, inner, outer, put };
}

describe("archiving a shape", () => {
  it("refuses one that an active shape nests, naming it", () => {
    const { shapes, inner, put } = nested();

    const problems = refusal(() => put(inner.id));

    expect(told(problems)).toContain("outer-flow");
    expect(shapes.get(inner.id)?.status).toBe("active");
  });

  it("refuses a maorch shape, which is switched off instead", () => {
    const { shapes, archive } = world();
    shapes.add(persistent({ origin: { kind: "maorch", id: "maorch" } }));

    const problems = refusal(() =>
      archive.execute(new ArchiveShapeCommand(by(human), "review-loop")),
    );

    expect(told(problems)).toMatch(/switch.*(off|on)/i);
  });

  it("does not tell an agent of an archived shape it may not change", () => {
    const { shapes, archive } = world();
    shapes.add(persistent({ status: "archived" }));
    const ask = (ref: string) => () =>
      archive.execute(new ArchiveShapeCommand(by(), ref, true));

    // A global shape, which the agent of `p1` may not change.
    expect(ask("s1")).toThrow(
      "No shape is named `s1`; use a listed name, or the id of an ephemeral one.",
    );
  });

  it("brings an archived shape back", () => {
    const { outer, put } = nested();

    expect(put(outer.id)).toMatchObject({
      id: outer.id,
      status: "archived",
    });
    expect(put(outer.id, true)).toMatchObject({
      id: outer.id,
      status: "active",
    });
  });

  it("refuses to bring back a shape whose graph no longer passes", () => {
    const { shapes, inner, outer, put } = nested();
    put(outer.id);
    put(inner.id);

    const problems = refusal(() => put(outer.id, true));

    expect(places(problems)).toContain("node n");
    expect(shapes.get(outer.id)?.status).toBe("archived");
  });
});
