import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  IMPORTED_DESCRIPTION,
  IMPORTED_TOPIC,
  importShortfall,
  planImport,
  repoKeys,
  repoPaths,
  withImported,
} from "../../../src/features/memory/domain/model/memory-import.ts";

describe("memory-import", () => {
  it("repoPaths resolves, dedupes and skips empty workspaces", () => {
    expect(
      repoPaths(["/r/app", null, "", undefined, "/r/x/../app", "rel"]),
    ).toEqual([resolve("/r/app"), resolve("rel")]);
  });

  it("repoKeys leaves out a key that stands for two paths", () => {
    expect(repoKeys(["/r/app", "/s/app", "/r/web"])).toEqual(
      new Map([["web", "/r/web"]]),
    );
  });

  it("planImport sends prefixed lines to their project and the rest to role", () => {
    expect(
      planImport(
        "/a/MEMORY.md",
        ["app: one", "In APP, two", "in app: three", "apps: no", "see app: no"],
        new Map([["app", "/r/app"]]),
      ),
    ).toEqual({
      file: "/a/MEMORY.md",
      role: ["apps: no", "see app: no"],
      projects: [
        { key: "app", path: "/r/app", notes: ["one", "two", "three"] },
      ],
    });
  });

  it("withImported starts the imported topic when there is none", () => {
    expect(IMPORTED_TOPIC).toBe("imported");
    expect(IMPORTED_DESCRIPTION).toBe(
      "Notes moved from the old MEMORY.md; sort them into topics.",
    );
    expect(withImported(null, ["a"])).toEqual({
      name: IMPORTED_TOPIC,
      description: IMPORTED_DESCRIPTION,
      always: false,
      modified: null,
      notes: ["a"],
    });
  });

  it("withImported appends all notes, duplicates kept, to a new object", () => {
    const existing = {
      name: IMPORTED_TOPIC,
      description: "mine",
      always: true,
      modified: null,
      notes: ["a"],
    };
    const next = withImported(existing, ["a", "b <!-- msg:m1 -->"]);
    expect(next).not.toBe(existing);
    expect(next).toEqual({
      ...existing,
      notes: ["a", "a", "b <!-- msg:m1 -->"],
    });
    expect(existing.notes).toEqual(["a"]);
  });

  it("importShortfall reports only when fewer lines were written than read", () => {
    expect(importShortfall("/a/MEMORY.md", 1, "- a\n\n- b\n")).toBe(
      "kept /a/MEMORY.md: wrote 1 of its 2 lines; nothing deleted",
    );
    expect(importShortfall("/a/MEMORY.md", 2, "- a\n- b\n")).toBeNull();
    expect(importShortfall("/a/MEMORY.md", 0, null)).toBeNull();
  });
});
