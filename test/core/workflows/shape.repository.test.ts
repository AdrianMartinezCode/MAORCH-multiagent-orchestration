// The contract of `ShapeRepository`, for the in-memory fake and for SQLite.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { DomainError } from "../../../src/core/shared/domain.error.ts";
import { SqliteShapeRepository } from "../../../src/features/workflows/adapters/out/sqlite/sqlite-shape.repository.ts";
import { ShapeConflictError } from "../../../src/features/workflows/domain/errors/shape-conflict.error.ts";
import { ShapeNameTakenError } from "../../../src/features/workflows/domain/errors/shape-name-taken.error.ts";
import {
  Shape,
  type ShapeChange,
} from "../../../src/features/workflows/domain/model/shape.ts";
import type { ShapeRepository } from "../../../src/features/workflows/ports/out/shape.repository.ts";
import { InMemoryShapeRepository } from "../fakes/in-memory-shape.repository.ts";
import { forked } from "./support/check.ts";
import { ephemeral, madeBy, persistent } from "./support/shapes.ts";

type Store = { repo: ShapeRepository; close: () => void };

const stores: [string, () => Store][] = [
  [
    "InMemoryShapeRepository",
    () => ({ repo: new InMemoryShapeRepository(), close: () => {} }),
  ],
  [
    "SqliteShapeRepository",
    () => {
      const db = openDatabase(":memory:");
      return {
        repo: new SqliteShapeRepository(db),
        close: () => db.close(),
      };
    },
  ],
];

const byHuman: ShapeChange = {
  origin: { kind: "human", id: "adrian" },
  madeBy: { agent: null, task: null, at: "2027-01-02T00:00:00.000Z" },
  tainted: false,
  title: "Second title",
  graph: forked,
};

describe.each(stores)("%s", (_, open) => {
  let store: Store;
  let repo: ShapeRepository;

  beforeEach(() => {
    store = open();
    repo = store.repo;
  });

  afterEach(() => {
    store.close();
  });

  const add = (...shapes: Shape[]) => {
    for (const shape of shapes) repo.add(shape);
  };
  const ids = (shapes: readonly { id: string }[]) => shapes.map((s) => s.id);

  describe("add and get", () => {
    it.each([
      ["persistent", persistent()],
      ["ephemeral", ephemeral()],
      [
        "system",
        persistent({
          origin: { kind: "maorch", id: "maorch" },
          madeBy: { agent: null, task: null, at: madeBy.at },
          system: true,
        }),
      ],
      [
        "tainted and made from another",
        persistent({ tainted: true, madeFrom: { id: "e0", version: 2 } }),
      ],
    ])("returns a %s shape as it was stored", (_, shape) => {
      repo.add(shape);
      expect(repo.get(shape.id)).toStrictEqual(shape);
    });

    it("returns null for an unknown id or version", () => {
      repo.add(persistent());
      expect(repo.get("nope")).toBeNull();
      expect(repo.get("s1", 2)).toBeNull();
    });
  });

  it("tells who made each version, the newest first", () => {
    const first = persistent();
    add(first, persistent({ id: "s2", name: "other" }));
    repo.addVersion(Shape.newVersion(first, byHuman));
    expect(repo.versions("s1")).toStrictEqual([
      { version: 2, origin: byHuman.origin, madeBy: byHuman.madeBy },
      { version: 1, origin: first.origin, madeBy: first.madeBy },
    ]);
    expect(repo.versions("nope")).toStrictEqual([]);
  });

  describe("addVersion", () => {
    it("makes the next version the latest and keeps the earlier one", () => {
      const first = persistent();
      repo.add(first);
      const next = Shape.newVersion(first, byHuman);
      repo.addVersion(next);
      expect(repo.get("s1")).toEqual(next);
      expect(repo.get("s1", 2)).toEqual(next);
      expect(repo.get("s1", 1)).toEqual(first);
    });

    it("gives an earlier version the current status", () => {
      const first = persistent();
      repo.add(first);
      repo.addVersion(Shape.newVersion(first, byHuman));
      repo.setStatus({ id: "s1", version: 2, status: "active" }, "archived");
      expect(repo.get("s1", 1)).toEqual({ ...first, status: "archived" });
    });

    it("refuses a version made from one that is no longer the latest", () => {
      const first = persistent();
      repo.add(first);
      const next = Shape.newVersion(first, byHuman);
      repo.addVersion(next);
      expect(() =>
        repo.addVersion(Shape.newVersion(first, { ...byHuman, title: "Late" })),
      ).toThrow(ShapeConflictError);
      expect(repo.get("s1")).toEqual(next);
    });

    it("refuses a version made before the status changed", () => {
      const first = persistent();
      repo.add(first);
      repo.setStatus(first, "archived");
      expect(() => repo.addVersion(Shape.newVersion(first, byHuman))).toThrow(
        ShapeConflictError,
      );
      expect(repo.get("s1")).toEqual({ ...first, status: "archived" });
      expect(repo.get("s1", 2)).toBeNull();
    });

    it("refuses a version of an unknown shape", () => {
      expect(() =>
        repo.addVersion(Shape.newVersion(persistent(), byHuman)),
      ).toThrow(ShapeConflictError);
      expect(repo.get("s1")).toBeNull();
    });
  });

  describe("setStatus", () => {
    it("changes the status at the same version", () => {
      const shape = persistent();
      repo.add(shape);
      repo.setStatus(shape, "archived");
      expect(repo.get("s1")).toEqual({ ...shape, status: "archived" });
    });

    it("expires an ephemeral shape", () => {
      const shape = ephemeral();
      repo.add(shape);
      repo.setStatus(shape, "expired");
      expect(repo.get("e1")).toEqual({ ...shape, status: "expired" });
    });

    it.each([
      ["version", { id: "s1", version: 2, status: "active" } as const],
      ["status", { id: "s1", version: 1, status: "draft" } as const],
    ])("refuses a read with another %s", (_, read) => {
      const shape = persistent();
      repo.add(shape);
      expect(() => repo.setStatus(read, "archived")).toThrow(
        ShapeConflictError,
      );
      expect(repo.get("s1")).toEqual(shape);
    });
  });

  describe("names", () => {
    it.each(["active", "draft"] as const)(
      "refuses a second shape with the name of an %s one in the scope",
      (status) => {
        repo.add(persistent({ status }));
        expect(() => repo.add(persistent({ id: "s2" }))).toThrow(
          ShapeNameTakenError,
        );
        expect(repo.get("s2")).toBeNull();
        expect(ids(repo.list())).toEqual(["s1"]);
      },
    );

    it("does not count archived, ephemeral or other scopes' shapes", () => {
      add(
        persistent({ id: "old", scope: "project:p1", status: "archived" }),
        ephemeral(),
        persistent(),
        persistent({ id: "p", scope: "project:p1" }),
        persistent({ id: "q", scope: "project:p2" }),
        ephemeral({ id: "e2" }),
      );
      expect(repo.list()).toHaveLength(6);
    });

    it("refuses to restore a shape whose name was taken", () => {
      const old = persistent({ id: "old", status: "archived" });
      add(old, persistent());
      expect(() => repo.setStatus(old, "active")).toThrow(ShapeNameTakenError);
      expect(repo.get("old")).toEqual(old);
    });
  });

  describe("findByName", () => {
    it("finds the persistent shapes of every status at their latest version", () => {
      const first = persistent();
      const archived = persistent({
        id: "s2",
        scope: "project:p1",
        status: "archived",
      });
      const draft = persistent({
        id: "s3",
        scope: "project:p2",
        status: "draft",
      });
      add(
        first,
        archived,
        draft,
        ephemeral(),
        persistent({ id: "s4", name: "other" }),
      );
      const next = Shape.newVersion(first, byHuman);
      repo.addVersion(next);
      const found = repo.findByName("review-loop");
      expect(found.unreadable).toEqual([]);
      expect(
        [...found.shapes].sort((a, b) => a.id.localeCompare(b.id)),
      ).toEqual([next, archived, draft]);
    });

    it("finds only the shapes of the scope asked for", () => {
      add(persistent(), persistent({ id: "s2", scope: "project:p1" }));
      expect(ids(repo.findByName("review-loop", "project:p1").shapes)).toEqual([
        "s2",
      ]);
    });

    it("finds nothing for an unknown name", () => {
      repo.add(persistent());
      expect(repo.findByName("nope")).toEqual({
        shapes: [],
        unreadable: [],
      });
    });
  });

  describe("list", () => {
    it("lists the latest version of each shape without its graph", () => {
      const first = persistent();
      repo.add(first);
      const next = Shape.newVersion(first, byHuman);
      repo.addVersion(next);
      const { graph: _graph, ...summary } = next;
      expect(repo.list()).toStrictEqual([summary]);
    });

    it("orders by name, then scope, then id", () => {
      add(
        persistent({ id: "d", name: "b" }),
        persistent({ id: "c", name: "a", scope: "project:p1" }),
        ephemeral({ id: "z", name: "a" }),
        persistent({ id: "x", name: "a" }),
      );
      expect(ids(repo.list())).toEqual(["x", "c", "z", "d"]);
    });

    const seed = () =>
      add(
        persistent({ id: "global" }),
        persistent({
          id: "plugin",
          scope: "plugin:x",
          origin: { kind: "plugin", id: "x" },
        }),
        persistent({ id: "mine", scope: "project:p1", status: "archived" }),
        persistent({ id: "theirs", scope: "project:p2" }),
        ephemeral({ id: "tree", scope: "project:p2", status: "expired" }),
        ephemeral({ id: "other-tree", topTask: "t2" }),
      );
    const sorted = (shapes: readonly { id: string }[]) => ids(shapes).sort();

    it("shows what is seen from a project and a tree of tasks", () => {
      seed();
      expect(
        sorted(repo.list({ seenFrom: { project: "p1", topTask: "t1" } })),
      ).toEqual(["global", "mine", "plugin", "tree"]);
    });

    it("shows no project's shapes from no project", () => {
      seed();
      expect(
        sorted(repo.list({ seenFrom: { project: null, topTask: "t1" } })),
      ).toEqual(["global", "plugin", "tree"]);
    });

    it("keeps only the statuses asked for", () => {
      seed();
      expect(sorted(repo.list({ statuses: ["archived", "expired"] }))).toEqual([
        "mine",
        "tree",
      ]);
    });

    it("keeps only the lifetimes asked for", () => {
      seed();
      expect(sorted(repo.list({ lifetimes: ["ephemeral"] }))).toEqual([
        "other-tree",
        "tree",
      ]);
    });

    it("applies all the filters together", () => {
      seed();
      expect(
        ids(
          repo.list({
            seenFrom: { project: "p1", topTask: "t1" },
            statuses: ["active", "expired"],
            lifetimes: ["ephemeral"],
          }),
        ),
      ).toEqual(["tree"]);
    });

    it("lists the ephemeral shapes of a top task", () => {
      seed();
      const found = repo.ephemeralOf("t1");
      expect(ids(found)).toEqual(["tree"]);
      expect(found[0]).not.toHaveProperty("graph");
    });
  });

  describe("default switches", () => {
    it("has everything on while nothing was set", () => {
      expect(repo.switches()).toEqual({ all: true, named: new Map() });
    });

    it("sets the switch of all apart from the named ones", () => {
      repo.setSwitch(null, false);
      expect(repo.switches()).toEqual({ all: false, named: new Map() });
      repo.setSwitch("review-loop", true);
      expect(repo.switches()).toEqual({
        all: false,
        named: new Map([["review-loop", true]]),
      });
    });

    it("replaces a switch that is set again", () => {
      repo.setSwitch("review-loop", false);
      repo.setSwitch("review-loop", true);
      repo.setSwitch(null, false);
      repo.setSwitch(null, true);
      expect(repo.switches()).toEqual({
        all: true,
        named: new Map([["review-loop", true]]),
      });
    });
  });

  describe("errors", () => {
    it.each([
      [
        "a conflict",
        ShapeConflictError,
        () => repo.setStatus(persistent({ status: "draft" }), "active"),
      ],
      [
        "a taken name",
        ShapeNameTakenError,
        () => repo.add(persistent({ id: "s2" })),
      ],
    ])("reports %s as a domain conflict", (_, type, refused) => {
      repo.add(persistent());
      let thrown: unknown;
      try {
        refused();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(type);
      expect(thrown).toBeInstanceOf(DomainError);
      expect(thrown).toMatchObject({ kind: "conflict" });
    });
  });
});
