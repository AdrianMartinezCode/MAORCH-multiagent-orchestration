// The table "Where each file went" of docs/plan/workflow-graphs/w6-defaults.md
// against today's workflow folders. It goes when W7 removes the folders.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../../..");
const defaults = join(root, "src/features/workflows/defaults");
const read = (path: string) => readFileSync(path, "utf8");

/** Folders that a later slice converts. Take one out when its rows are added. */
const OPEN = [
  "workflows/bug-hunt",
  "workflows/onboard-repo",
  "workflows/eval-review",
  "workflows/eval-investigate",
];

const workflowsIn = (path: string): string[] =>
  existsSync(join(root, path))
    ? readdirSync(join(root, path)).map((name) => `${path}/${name}`)
    : [];

const folders = [
  ...workflowsIn("workflows"),
  ...readdirSync(join(root, "agents")).flatMap((agent) =>
    workflowsIn(`agents/${agent}/workflows`),
  ),
];
const converted = folders.filter((folder) => !OPEN.includes(folder));

const filesOf = (folder: string): string[] =>
  readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
    .map((file) => `${folder}/${file}`)
    .filter((file) => statSync(join(root, file)).isFile());

const table =
  read(join(root, "docs/plan/workflow-graphs/w6-defaults.md")).split(
    "## Where each file went",
  )[1] ?? "";
const rows = [...table.matchAll(/^\| `([^`]+)` \| (.+) \|$/gm)].map((m) => ({
  file: m[1] as string,
  place: m[2] as string,
}));

/** A markdown file without its front matter. */
const body = (text: string) => text.replace(/^---\n[\s\S]*?\n---\n/, "").trim();

describe("where each file of the workflow folders went", () => {
  it("lists as open only folders that are there", () => {
    expect(OPEN.filter((folder) => !folders.includes(folder))).toEqual([]);
  });

  it("has one row for each file of the converted folders, and no other", () => {
    expect(rows.map((r) => r.file).sort()).toEqual(
      converted.flatMap(filesOf).sort(),
    );
  });

  const kept = rows.filter((r) => r.place.includes("word for word"));

  it.each(kept)("keeps $file word for word", ({ file, place }) => {
    const copy = /`([^`]+\.md)`/.exec(place)?.[1] ?? "";

    expect(read(join(defaults, copy)).trim()).toBe(
      body(read(join(root, file))),
    );
  });
});
