// The names the human gives a shape, and the kinds of refusal.
import { beforeEach, describe, expect, it } from "vitest";
import { ArchiveShapeCommand } from "../../../src/features/workflows/commands/archive-shape/archive-shape.command.ts";
import { ChangeShapeCommand } from "../../../src/features/workflows/commands/change-shape/change-shape.command.ts";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import type { ShapeScope } from "../../../src/features/workflows/domain/model/shape.ts";
import { GetShapeQuery } from "../../../src/features/workflows/queries/get-shape/get-shape.query.ts";
import {
  builder,
  by,
  content,
  human,
  places,
  refusal,
  world,
} from "./support/shape-use-cases.ts";

describe("shape names as the human gives them", () => {
  let w: ReturnType<typeof world>;
  beforeEach(() => {
    w = world();
  });

  /** Defines `review-loop` in `scope` and gives its id. */
  const make = (scope: ShapeScope) => {
    const before = new Set(w.shapes.list().map((s) => s.id));
    w.define.execute(
      new DefineShapeCommand(by(human), content(), "persistent", scope),
    );
    return w.shapes.list().find((s) => !before.has(s.id))?.id as string;
  };
  const get = (ref: string, actor = human) =>
    w.get.execute(new GetShapeQuery(actor, ref)).shape;
  const archive = (ref: string, restore = false) =>
    w.archive.execute(new ArchiveShapeCommand(by(human), ref, restore));

  it("finds a project shape by a name that fits only it", () => {
    const id = make("project:p1");

    expect(get("review-loop").id).toBe(id);
    expect(archive("review-loop").status).toBe("archived");
  });

  it("lists each id and scope of a name that fits several", () => {
    const wide = make("global");
    const own = make("project:p1");

    let message = "";
    try {
      get("review-loop");
    } catch (e) {
      message = (e as Error).message;
    }

    for (const part of [wide, own, "global", "project:p1"]) {
      expect(message).toContain(part);
    }
    expect(get("review-loop", builder).id).toBe(own);
  });

  it("takes an id or global:<name> where the name fits several", () => {
    const wide = make("global");
    const own = make("project:p1");

    expect(() => get("review-loop")).toThrow(own);
    expect(get("global:review-loop").id).toBe(wide);
    expect(get(own).id).toBe(own);
  });

  it("prefers the shape in use, and the archived one to restore", () => {
    const used = make("project:p1");
    const gone = make("project:p2");
    archive(gone);

    expect(get("review-loop").id).toBe(used);
    expect(archive("review-loop", true)).toMatchObject({
      id: gone,
      status: "active",
    });
  });

  it("refuses a stale version as a conflict, and other writes as invalid", () => {
    const id = make("global");
    const change = (version: number, shape: unknown) => () =>
      w.change.execute(new ChangeShapeCommand(by(human), id, version, shape));

    expect(change(9, content())).toThrow(
      expect.objectContaining({
        kind: "conflict",
        problems: [expect.objectContaining({ at: "version" })],
      }),
    );
    expect(change(1, content({ start: "nowhere" }))).toThrow(
      expect.objectContaining({ kind: "invalid" }),
    );
  });

  it("refuses a scope that is none, at scope", () => {
    const problems = refusal(() => make("nonsense" as ShapeScope));

    expect(places(problems)).toContain("scope");
    expect(w.shapes.list()).toEqual([]);
  });
});
