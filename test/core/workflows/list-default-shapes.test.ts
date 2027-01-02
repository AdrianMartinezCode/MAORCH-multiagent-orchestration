import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsDefaultShapeReader } from "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";
import { ListDefaultShapesQuery } from "../../../src/features/workflows/queries/list-default-shapes/list-default-shapes.query.ts";
import { ListDefaultShapesUseCase } from "../../../src/features/workflows/queries/list-default-shapes/list-default-shapes.use-case.ts";
import { defaultsWorld, outerOn } from "./support/default-shapes.ts";
import { content } from "./support/shape-use-cases.ts";

describe("listing the default shapes", () => {
  let w: ReturnType<typeof defaultsWorld>;
  beforeEach(() => {
    w = defaultsWorld();
    w.files.write("review-loop");
    w.files.write("outer-flow", outerOn("done"));
  });
  afterEach(() => w.files.dispose());

  const list = () =>
    new ListDefaultShapesUseCase(
      w.shapes,
      new FsDefaultShapeReader(w.files.folder),
    ).execute(new ListDefaultShapesQuery());

  const row = (name: string, extra: Record<string, unknown> = {}) => ({
    name,
    status: "active",
    version: 1,
    system: false,
    switchedOn: true,
    neededBy: [],
    offFor: null,
    ...extra,
  });

  it("lists a default that was never stored as missing, sorted by name", () => {
    expect(list()).toEqual([
      row("outer-flow", {
        status: "missing",
        version: null,
        offFor: "review-loop",
      }),
      row("review-loop", { status: "missing", version: null }),
    ]);
  });

  it("says which nested default keeps one that is switched on off", () => {
    w.shapes.setSwitch("review-loop", false);
    w.run();

    expect(list()).toEqual([
      row("outer-flow", { status: "archived", offFor: "review-loop" }),
      row("review-loop", { status: "archived", switchedOn: false }),
    ]);
  });

  it("needs nothing for a system default whose file is gone", () => {
    w.files.write("outer-flow", outerOn("done"), { system: true });
    w.run();
    w.files.remove("outer-flow");
    w.run();

    expect(list()).toEqual([
      row("outer-flow", { status: "archived" }),
      row("review-loop"),
    ]);
  });

  it("gives the human's own switch of a system default and of one it needs", () => {
    w.files.write("starter", content({ name: "starter" }), { system: true });
    w.files.write("outer-flow", outerOn("done"), { system: true });
    w.shapes.setSwitch("starter", false);
    w.shapes.setSwitch("review-loop", false);
    w.run();

    expect(list()).toEqual([
      row("outer-flow", { system: true }),
      row("review-loop", { switchedOn: false, neededBy: ["outer-flow"] }),
      row("starter", { system: true, switchedOn: false }),
    ]);
  });
});
