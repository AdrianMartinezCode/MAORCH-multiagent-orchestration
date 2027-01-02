import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsDefaultShapeReader } from "../../../src/features/workflows/adapters/out/fs/fs-default-shape.reader.ts";
import { readShapeContent } from "../../../src/features/workflows/adapters/out/json/shape-json.mapper.ts";
import { atNode } from "../../../src/features/workflows/domain/model/graph-check-problem.ts";
import { defaultsFolder, defaultsWorld } from "./support/default-shapes.ts";
import { agentStep, content } from "./support/shape-use-cases.ts";

/** `content` whose one agent step has these instructions. */
const told = (instructions: unknown, extra: Record<string, unknown> = {}) =>
  content({
    nodes: [{ ...agentStep, instructions }, content().nodes[1]],
    ...extra,
  });

const from = (path: unknown) => ({ $file: path });

describe("the texts a default shape file takes from files", () => {
  let files: ReturnType<typeof defaultsFolder>;
  let outside: string;
  beforeEach(() => {
    files = defaultsFolder();
    outside = mkdtempSync(join(tmpdir(), "outside-defaults-"));
    writeFileSync(join(outside, "secret.md"), "Not a default text\n");
  });
  afterEach(() => {
    files.dispose();
    rmSync(outside, { recursive: true, force: true });
  });

  const all = () => new FsDefaultShapeReader(files.folder).all();
  const inside = (path: string) => join(files.folder, path);

  it("are the text of the .md file, its trailing whitespace trimmed", () => {
    mkdirSync(inside("review-loop"));
    files.raw("review-loop/build.md", "  Build it.\n\nThen check it.\n  \n");
    files.raw("description.md", "Builds and reviews, from a file\n");
    files.write(
      "review-loop",
      told(from("review-loop/build.md"), {
        description: from("description.md"),
      }),
    );

    expect(all()).toMatchObject([
      {
        name: "review-loop",
        draft: {
          description: "Builds and reviews, from a file",
          graph: {
            nodes: [
              { id: "a", instructions: "  Build it.\n\nThen check it." },
              { id: "done" },
            ],
          },
        },
      },
    ]);
  });

  it.each<[string, () => unknown]>([
    ["names a file that is missing", () => "gone.md"],
    [
      "leaves the folder with ..",
      () => relative(files.folder, join(outside, "secret.md")),
    ],
    [
      "is an absolute path, even into the folder",
      () => {
        files.raw("absolute.md", "Do it");
        return inside("absolute.md");
      },
    ],
    [
      "is a symlink to a file outside",
      () => {
        symlinkSync(join(outside, "secret.md"), inside("link.md"));
        return "link.md";
      },
    ],
    [
      "goes through a symlinked folder to outside",
      () => {
        symlinkSync(outside, inside("linked"), "dir");
        return "linked/secret.md";
      },
    ],
    [
      "names a file that is not .md",
      () => {
        files.raw("build.txt", "Do it");
        return "build.txt";
      },
    ],
    [
      "names a directory",
      () => {
        mkdirSync(inside("folder.md"));
        return "folder.md";
      },
    ],
  ])("break their default alone when a path %s", (_, path) => {
    const written = path() as string;
    files.raw("sound.md", "Sound text\n");
    files.write("review-loop", told(from(written)));
    files.write("sound", told(from("sound.md"), { name: "sound" }));

    const [bad, good] = all();

    expect(good).toMatchObject({
      name: "sound",
      draft: { graph: { nodes: [{ instructions: "Sound text" }, {}] } },
    });
    expect(bad).toMatchObject({ name: "review-loop" });
    expect(bad).not.toHaveProperty("draft");
    const problems = bad && "problems" in bad ? bad.problems : [];
    const there = problems
      .filter((p) => p.at === atNode("a"))
      .map((p) => p.problem)
      .join("\n");
    expect(there).toContain("instructions");
    expect(there).toContain(written);
  });

  it.each<[string, unknown, string[]]>([
    ["$file is no string", from(7), ["instructions"]],
    [
      "the object has one more key than $file",
      { ...from("sound.md"), trim: false },
      ["instructions", "sound.md"],
    ],
  ])("break their default alone when %s", (_, instructions, says) => {
    files.raw("sound.md", "Sound text\n");
    files.write("review-loop", told(instructions));
    files.write("sound", told(from("sound.md"), { name: "sound" }));

    const [bad, good] = all();

    expect(good).toMatchObject({
      name: "sound",
      draft: { graph: { nodes: [{ instructions: "Sound text" }, {}] } },
    });
    expect(bad).toMatchObject({ name: "review-loop" });
    expect(bad).not.toHaveProperty("draft");
    const problems = bad && "problems" in bad ? bad.problems : [];
    const there = problems
      .filter((p) => p.at === atNode("a"))
      .map((p) => p.problem)
      .join("\n");
    for (const word of says) expect(there).toContain(word);
  });

  it("make a new version of the default when one changes", () => {
    const w = defaultsWorld();
    try {
      writeFileSync(join(w.files.folder, "build.md"), "Build it\n");
      w.files.write("review-loop", told(from("build.md")));
      w.run();
      expect(w.stored("review-loop")?.version).toBe(1);

      writeFileSync(join(w.files.folder, "build.md"), "Build it well\n");
      w.run();
      expect(w.stored("review-loop")?.version).toBe(2);

      w.run();
      expect(w.stored("review-loop")?.version).toBe(2);
    } finally {
      w.files.dispose();
    }
  });

  it("are not read for a shape that is no default file", () => {
    const read = readShapeContent(told(from("a.md")));

    expect(read).toMatchObject({
      problems: expect.arrayContaining([
        expect.objectContaining({ at: atNode("a") }),
      ]),
    });
  });
});
