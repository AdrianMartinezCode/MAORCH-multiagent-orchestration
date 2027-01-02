import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULTS_FOLDER,
  FsDefaultShapeReader,
} from "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";
import { defaultsFolder } from "./support/default-shapes.ts";
import { content } from "./support/shape-use-cases.ts";

const wrapped = (shape: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ ...extra, shape });

const broken = (name: string) =>
  expect.objectContaining({
    name,
    problems: expect.arrayContaining([
      { at: expect.any(String), problem: expect.any(String) },
    ]),
  });

describe("the default shape files", () => {
  let files: ReturnType<typeof defaultsFolder>;
  beforeEach(() => {
    files = defaultsFolder();
  });
  afterEach(() => files.dispose());

  const all = () => new FsDefaultShapeReader(files.folder).all();

  it("are the .json files of the folder, read as drafts, by name", () => {
    files.write("b-shape");
    files.write("a-shape", content({ name: "a-shape" }), { system: true });
    files.raw("notes.txt", "not a shape");

    expect(all()).toMatchObject([
      { name: "a-shape", system: true, draft: { name: "a-shape" } },
      { name: "b-shape", system: false, draft: { whenToUse: "A change" } },
    ]);
    expect(all()).toHaveLength(2);
  });

  it.each([
    ["is not JSON", "{"],
    ["has an unknown field", wrapped(content(), { colour: "red" })],
    ["has a system that is no boolean", wrapped(content(), { system: "yes" })],
    ["has no shape", "{}"],
    ["has a shape that does not read", wrapped(content({ colour: "red" }))],
    ["has an empty title", wrapped(content({ title: " " }))],
    ["has an empty description", wrapped(content({ description: "" }))],
    ["has an empty when_to_use", wrapped(content({ when_to_use: "" }))],
  ])("are broken when one %s", (_, text) => {
    files.raw("review-loop.json", text);

    const [file] = all();

    expect(file).toEqual(broken("review-loop"));
    expect(file).not.toHaveProperty("draft");
  });

  it("are broken when one has a bad name", () => {
    files.write("Bad_Name");

    expect(all()).toEqual([broken("Bad_Name")]);
  });

  it("are broken when a shape's name is not the file's, and tell that name", () => {
    files.write("other", content());

    expect(all()).toEqual([broken("other")]);
    expect(all()[0]).toMatchObject({ declared: "review-loop" });
  });

  it("are both broken when two declare one shape name", () => {
    files.write("review-loop");
    files.write("copy", content());

    expect(all()).toEqual([broken("copy"), broken("review-loop")]);
  });

  it("cannot be listed from a folder that is missing", () => {
    const reader = new FsDefaultShapeReader(join(files.folder, "nowhere"));

    expect(() => reader.all()).toThrow();
  });

  it("are found beside the code, whatever the working directory", async () => {
    const folder = fileURLToPath(
      new URL("../../../src/features/workflows/defaults", import.meta.url),
    );
    const before = new FsDefaultShapeReader().all();
    const cwd = process.cwd();
    try {
      process.chdir(files.folder);
      vi.resetModules();
      const again = await import(
        "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts"
      );

      expect(isAbsolute(DEFAULTS_FOLDER)).toBe(true);
      expect(join(again.DEFAULTS_FOLDER, ".")).toBe(join(folder, "."));
      expect(new again.FsDefaultShapeReader().all()).toEqual(before);
    } finally {
      process.chdir(cwd);
    }
  });

  it("hold the shapes of the plan in the real folder", () => {
    expect(new FsDefaultShapeReader().all().map((f) => f.name)).toEqual([
      "bug-hunt",
      "bug-hunt-package",
      "dev-change",
      "eval-investigate",
      "eval-review",
      "onboard-repo",
      "quick-change",
      "server-health",
      "step-build",
      "step-debug",
      "step-research",
      "step-review",
      "step-scout",
      "step-spec",
      "step-ui-check",
      "verify-change",
    ]);
  });
});
