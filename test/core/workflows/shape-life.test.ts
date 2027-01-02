// The use cases of shapes together, on the SQLite store.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { SqliteShapeRepository } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-shape.repository.ts";
import { ArchiveShapeCommand } from "../../../src/features/workflows/commands/archive-shape/archive-shape.command.ts";
import { ChangeShapeCommand } from "../../../src/features/workflows/commands/change-shape/change-shape.command.ts";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { ExpireShapesCommand } from "../../../src/features/workflows/commands/expire-shapes/expire-shapes.command.ts";
import { PersistShapeCommand } from "../../../src/features/workflows/commands/persist-shape/persist-shape.command.ts";
import { GetShapeQuery } from "../../../src/features/workflows/queries/get-shape/get-shape.query.ts";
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

let dir: string;
let db: ReturnType<typeof openDatabase>;
let app: ReturnType<typeof world>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "shape-life-test-"));
  db = openDatabase(join(dir, "agents.db"));
  app = world(
    new SqliteShapeRepository(db),
    new SqliteUnitOfWork({
      transaction: (work) => db.transaction(work)(),
    }),
  );
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const alter = (ref: string, version: number, title: string) =>
  app.change.execute(
    new ChangeShapeCommand(by(), ref, version, content({ title })),
  );

const put = (ref: string, restore = false) =>
  app.archive.execute(new ArchiveShapeCommand(by(), ref, restore));

const titleOf = (ref: string, version: number) =>
  app.get.execute(new GetShapeQuery(human, ref, version)).shape.title;

describe("the life of a shape", () => {
  it("keeps every version readable from drawing to restoring", () => {
    const drawn = app.define.execute(new DefineShapeCommand(by(), content()));
    alter(drawn.id, 1, "Drawn again");
    const kept = app.persist.execute(new PersistShapeCommand(by(), drawn.id));
    const outer = app.define.execute(
      new DefineShapeCommand(by(), nesting("review-loop"), "persistent"),
    );
    alter("review-loop", 1, "Kept");

    expect(told(refusal(() => put("review-loop")))).toContain("outer-flow");
    put("outer-flow");
    expect(put("review-loop").status).toBe("archived");
    expect(put("review-loop", true).status).toBe("active");

    const passing = app.define.execute(
      new DefineShapeCommand(by(), content({ name: "passing" })),
    );
    expect(app.expire.execute(new ExpireShapesCommand("t1"))).toBe(2);

    expect([
      titleOf(drawn.id, 1),
      titleOf(drawn.id, 2),
      titleOf(kept.id, 1),
      titleOf(kept.id, 2),
      titleOf(outer.id, 1),
      titleOf(passing.id, 1),
    ]).toEqual([
      "Review loop",
      "Drawn again",
      "Drawn again",
      "Kept",
      "Review loop",
      "Review loop",
    ]);
  });

  it("refuses the second of two changes made from the same version", () => {
    const made = app.define.execute(
      new DefineShapeCommand(by(), content(), "persistent"),
    );
    alter("review-loop", 1, "First");

    const problems = refusal(() => alter("review-loop", 1, "Second"));

    expect(places(problems)).toContain("version");
    expect(titleOf(made.id, 2)).toBe("First");
  });
});
