import { describe, expect, it } from "vitest";
import { ExpireShapesCommand } from "../../../src/features/workflows/commands/expire-shapes/expire-shapes.command.ts";
import { world } from "./support/shape-use-cases.ts";
import { ephemeral, persistent } from "./support/shapes.ts";

describe("expiring shapes", () => {
  it("expires the ephemeral shapes of the tree once, and counts them", () => {
    const { shapes, expire } = world();
    shapes.add(ephemeral());
    shapes.add(ephemeral({ id: "e2" }));
    shapes.add(ephemeral({ id: "e3", topTask: "t2" }));
    shapes.add(persistent());

    expect(expire.execute(new ExpireShapesCommand("t1"))).toBe(2);
    expect(expire.execute(new ExpireShapesCommand("t1"))).toBe(0);
    expect(
      ["e1", "e2", "e3", "s1"].map((id) => shapes.get(id)?.status),
    ).toEqual(["expired", "expired", "active", "active"]);
  });
});
