// `pnpm cli shapes`, end to end on a real SQLite file.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../../src/main/cli-main.ts";
import {
  defaultsFolder,
  outerOn,
  readDefaultsFrom,
} from "../core/workflows/support/default-shapes.ts";
import { content, nesting } from "../core/workflows/support/shape-use-cases.ts";
import { Harness } from "../harness.ts";

let h: Harness;
let files: ReturnType<typeof defaultsFolder>;
beforeEach(() => {
  h = new Harness();
  h.writeAgent("builder", []);
  files = defaultsFolder();
  readDefaultsFrom(files.folder);
});
afterEach(() => {
  vi.restoreAllMocks();
  h.cleanup();
  files.dispose();
});

async function cli(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(
    ["--db", h.dbPath, "--agents", join(h.root, "agents"), "shapes", ...args],
    { out: (l) => out.push(l), err: (l) => err.push(l) },
  );
  const text = out.join("\n");
  return {
    code,
    text,
    all: [...out, ...err].join("\n"),
    lines: [...out, ...err].join("\n").split("\n"),
  };
}

/** Runs a command that has to work. */
async function ok(...args: string[]) {
  const ran = await cli(...args);
  expect(ran.code, ran.all).toBe(0);
  return ran;
}
const json = async (...args: string[]) =>
  JSON.parse((await ok(...args, "--json")).text);

function file(name: string, shape: unknown) {
  const path = join(h.root, name);
  writeFileSync(path, JSON.stringify(shape));
  return path;
}
const add = (shape: Record<string, unknown>, ...args: string[]) =>
  ok("import", file("in.json", shape), ...args);

const step = (id: string, outcomes: string[]) => ({
  id,
  kind: "agent",
  agent: "builder",
  instructions: "Do it",
  outcomes,
});
const end = (name: string) => ({
  id: name,
  kind: "end",
  name,
  result: "success",
});
const looping = content({
  start: "build",
  nodes: [
    step("build", ["done"]),
    step("review", ["approve", "changes"]),
    end("shipped"),
    end("given_up"),
  ],
  edges: [
    { from: "build", to: "review", on: "done" },
    { from: "review", to: "shipped", on: "approve" },
    { from: "review", to: "build", on: "changes", max_times: 3 },
    { from: "review", to: "given_up", on: "exhausted" },
  ],
});

describe("cli shapes", () => {
  it("lists the active shapes by name, and all with --all", async () => {
    await add(content({ name: "zeta", title: "Zeta flow" }));
    await add(content({ name: "alpha", title: "Alpha flow" }));
    await add(content({ name: "old", title: "Old flow" }));
    await ok("archive", "old");

    const { text } = await ok("list");
    const rows = text.split("\n");
    expect(rows).toHaveLength(2);
    for (const part of ["alpha", "global", "v1", "human", "Alpha flow"]) {
      expect(rows[0]).toContain(part);
    }
    expect(rows[1]).toContain("zeta");
    expect((await ok("list", "--all")).text).toMatch(
      /old.*archived|archived.*old/,
    );
    expect((await json("list")).shapes).toMatchObject([
      { name: "alpha" },
      { name: "zeta" },
    ]);
  });

  it("restores an archived shape", async () => {
    await add(content());
    await ok("archive", "review-loop");
    expect((await json("list")).shapes).toEqual([]);

    await ok("restore", "review-loop");

    expect((await json("list")).shapes).toMatchObject([
      { name: "review-loop" },
    ]);
  });

  it("shows a shape with its graph as text, or as JSON", async () => {
    await add(looping);

    const { text } = await ok("show", "review-loop");
    for (const part of [
      "Review loop",
      "Builds and reviews",
      "build",
      "review",
    ]) {
      expect(text).toContain(part);
    }
    expect(text).toContain("builder");
    expect(text).toMatch(/approve\s*->\s*shipped/);
    expect(text).toMatch(/changes\s*->\s*build/);
    expect(text).toContain("at most 3 times");
    expect(await json("show", "review-loop", "--version", "1")).toMatchObject({
      ref: "review-loop",
      shape: { name: "review-loop", version: 1 },
      graph: { start: "build" },
    });
  });

  it("imports what it exports, into another scope too", async () => {
    await add(looping);
    const first = JSON.parse((await ok("export", "review-loop")).text);
    expect(first).toMatchObject({
      name: "review-loop",
      when_to_use: "A change",
      not_for: "A question",
      start: "build",
    });

    await add(first, "--scope", "project:p1");
    const { shapes } = await json("list");
    const copy = shapes.find(
      (s: { scope: string }) => s.scope === "project:p1",
    );

    expect(JSON.parse((await ok("export", copy.ref)).text)).toEqual(first);
  });

  it("changes a shape from a file, and refuses a stale version", async () => {
    await add(content());
    const better = file("better.json", content({ title: "Better" }));

    await ok("import", better, "--change", "review-loop", "--version", "1");

    expect((await json("show", "review-loop")).shape).toMatchObject({
      title: "Better",
      version: 2,
    });
    const stale = await cli(
      "import",
      better,
      "--change",
      "review-loop",
      "--version",
      "1",
    );
    expect(stale.code).toBe(1);
    expect(stale.all).toContain("version");
  });

  it("refuses a bad file with every problem on its own line", async () => {
    const bad = file(
      "bad.json",
      content({
        nodes: [{ ...step("a", ["done"]), agent: "nobody" }, end("done")],
        edges: [
          { from: "a", to: "done", on: "done" },
          { from: "a", to: "nowhere", on: "other" },
        ],
      }),
    );

    const { code, lines } = await cli("import", bad);

    expect(code).toBe(1);
    const nobody = lines.findIndex((l) => l.includes("nobody"));
    const nowhere = lines.findIndex((l) => l.includes("nowhere"));
    expect(nobody).toBeGreaterThanOrEqual(0);
    expect(nowhere).toBeGreaterThanOrEqual(0);
    expect(nowhere).not.toBe(nobody);
  });

  it("switches defaults and says what stayed on and why", async () => {
    files.write("review-loop");
    files.write("other-loop", content({ name: "other-loop" }));
    files.write("outer-flow", outerOn("done"), { system: true });
    await ok("defaults", "on");
    await add(nesting("other-loop", { name: "my-flow" }));

    const kept = await ok("defaults", "off", "review-loop");
    expect(kept.text).toContain("review-loop");
    expect(kept.text).toContain("outer-flow");
    const broke = await ok("defaults", "off", "other-loop");
    expect(broke.text).toContain("other-loop");
    expect(broke.text).toContain("my-flow");

    expect((await json("defaults")).defaults).toMatchObject([
      { name: "other-loop", status: "archived", switchedOn: false },
      { name: "outer-flow", status: "active", system: true },
      {
        name: "review-loop",
        status: "active",
        switchedOn: false,
        neededBy: ["outer-flow"],
      },
    ]);
    expect((await ok("defaults")).text).toContain("review-loop");
  });

  it("prints list, show and defaults off as the human reads them", async () => {
    const titled = (name: string, title: string) => content({ name, title });
    const nests = (name: string, shape: string, title: string) =>
      nesting(shape, { name, title });
    files.write("review-loop", titled("review-loop", "Review loop"));
    files.write("other-loop", titled("other-loop", "Other loop"));
    files.write("wrapper", nests("wrapper", "other-loop", "Wrapper"));
    files.write("outer-flow", nests("outer-flow", "review-loop", "Outer"), {
      system: true,
    });
    await ok("defaults", "on");
    await add({ ...looping, name: "my-loop", title: "My loop" });
    await add(nests("my-flow", "other-loop", "My flow"));
    // Ids and times differ on each run.
    const steady = (text: string) =>
      text
        .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>")
        .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<at>");

    expect(steady((await ok("list")).text)).toMatchInlineSnapshot(`
      "my-flow      global  v1  human   My flow
      my-loop      global  v1  human   My loop
      other-loop   global  v1  maorch  Other loop
      outer-flow   global  v1  maorch  Outer
      review-loop  global  v1  maorch  Review loop
      wrapper      global  v1  maorch  Wrapper"
    `);
    expect(steady((await ok("show", "my-loop")).text)).toMatchInlineSnapshot(`
      "my-loop  global  v1  human  active
      id: <id>
      title: My loop
      description: Builds and reviews
      when to use: A change
      not for: A question
      versions:
        1  <at>  human  My loop
      graph, starting at build:
        build  [agent builder]
            "Do it"
            done -> review
        review  [agent builder]
            "Do it"
            approve -> shipped
            changes -> build (loop, at most 3 times)
            exhausted -> given_up
        shipped  [end "shipped": success]
        given_up  [end "given_up": success]"
    `);
    expect(steady((await ok("defaults", "off")).text)).toMatchInlineSnapshot(`
      "switched all defaults off
        other-loop: archived
        outer-flow stays on: the server starts it
        review-loop stays on: \`outer-flow\` needs it, which the server starts
        wrapper: archived
      \`my-flow\` (global) no longer passes its checks, and its start is refused until it is changed: node n: No shape is named \`other-loop\`; use a listed name, or the id of an ephemeral one."
    `);
    expect(steady((await ok("defaults")).text)).toMatchInlineSnapshot(`
      "other-loop   archived  v1  switched off
      outer-flow   active    v1  system: the server starts it; switched off
      review-loop  active    v1  needed by \`outer-flow\`; switched off
      wrapper      archived  v1  switched off"
    `);
    await ok("defaults", "on");
    expect(
      steady((await ok("defaults", "off", "other-loop")).text),
    ).toMatchInlineSnapshot(`
      "switched \`other-loop\` off
        other-loop: archived
        wrapper: archived, because it nests \`other-loop\`, which is not active
      \`my-flow\` (global) no longer passes its checks, and its start is refused until it is changed: node n: No shape is named \`other-loop\`; use a listed name, or the id of an ephemeral one."
    `);
  });

  it("exits 2 for an unknown subcommand", async () => {
    await ok("list");

    expect((await cli("frobnicate")).code).toBe(2);
  });
});
