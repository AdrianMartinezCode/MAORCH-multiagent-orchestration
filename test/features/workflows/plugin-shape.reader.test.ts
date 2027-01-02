// The two forms a plugin's `workflows/` may hold, read as shapes.
import { symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FsPluginShapeReader } from "../../../src/features/workflows/adapters/out/fs/fs-plugin-shape.reader.ts";
import type { PluginShapeFile } from "../../../src/features/workflows/domain/model/plugin-shape.ts";
import { jsonShape, pluginRepo, rootOf, write } from "./plugin-fixture.ts";

const read = (repo: string) =>
  new FsPluginShapeReader([rootOf(repo)]).all()[0]?.files ?? [];

const draftOf = (files: readonly PluginShapeFile[], name: string) => {
  const file = files.find((f) => f.name === name);
  if (!file || !("draft" in file)) {
    throw new Error(`no draft of ${name}: ${JSON.stringify(file)}`);
  }
  return file.draft;
};

const whyNot = (files: readonly PluginShapeFile[], name: string) => {
  const file = files.find((f) => f.name === name);
  if (!file || !("problems" in file)) return "";
  return file.problems.map((p) => `${p.at}: ${p.problem}`).join(" ");
};

describe("the shapes of a plugin", () => {
  it("reads a JSON file as `define` takes it, under the plugin's name", () => {
    const files = read(pluginRepo());
    expect(files.map((f) => f.ref)).toEqual([
      "audio.broken",
      "audio.master",
      "audio.one",
      "audio.small",
    ]);
    const one = draftOf(files, "one");
    expect(one.name).toBe("audio.one");
    expect(one.graph.nodes[0]).toMatchObject({ agent: "audio.dev" });
    expect(whyNot(files, "broken")).toMatch(/does not read as JSON/);
  });

  it("makes one `$owner` step of each file of a folder, gates kept", () => {
    const small = draftOf(read(pluginRepo()), "small");
    expect(small.name).toBe("audio.small");
    expect(small.description).toBe("Cut and then mix.");
    expect(small.graph.start).toBe("cut");
    expect(small.graph.nodes.map((n) => [n.id, n.kind])).toEqual([
      ["cut", "agent"],
      ["approve-cut", "human"],
      ["mix", "agent"],
      ["finished", "end"],
      ["stopped", "end"],
    ]);
    expect(small.graph.nodes[0]).toMatchObject({
      agent: "$owner",
      instructions: "Cut the silences.",
      documents: ["how-to-use"],
    });
    expect(small.graph.nodes[2]).toMatchObject({
      agent: "$owner",
      instructions: "Hand this step to `audio.dev`.\n\nMix the tracks.",
    });
    expect(small.graph.edges).toEqual([
      { from: "cut", to: "approve-cut", on: "done" },
      { from: "approve-cut", to: "mix", on: "approve" },
      { from: "approve-cut", to: "stopped", on: "stop" },
      { from: "mix", to: "finished", on: "done" },
    ]);
  });

  it("makes a bounded loop of a verification loop, with a way out", () => {
    const { graph } = draftOf(read(pluginRepo()), "master");
    expect(graph.start).toBe("make");
    expect(graph.nodes[0]).toMatchObject({
      id: "make",
      agent: "audio.dev",
      maxRuns: 2,
    });
    expect(graph.nodes[1]).toMatchObject({
      id: "listen",
      agent: "audio.checker",
      outcomes: ["pass", "fail"],
    });
    expect(graph.edges).toEqual([
      { from: "make", to: "listen", on: "made" },
      { from: "listen", to: "finished", on: "pass" },
      { from: "listen", to: "make", on: "fail", maxTimes: 1 },
      { from: "listen", to: "decide", on: "exhausted" },
      { from: "decide", to: "accepted", on: "accept" },
      { from: "decide", to: "stopped", on: "stop" },
    ]);
  });

  it("says why there is no shape, and reads the rest", () => {
    const repo = pluginRepo({
      ".agentbus/workflows/free/WORKFLOW.md":
        "---\nname: free\ndescription: Any way.\nkind: adaptive\n---\n",
      ".agentbus/workflows/free/a.md":
        "---\nname: a\ndescription: A.\n---\nA.\n",
      ".agentbus/workflows/both.json": JSON.stringify(jsonShape("both")),
      ".agentbus/workflows/both/WORKFLOW.md":
        "---\nname: both\ndescription: Both.\n---\n",
      ".agentbus/workflows/big.json": `${" ".repeat(65 * 1024)}{}`,
      ".agentbus/workflows/named.json": JSON.stringify(jsonShape("other")),
      ".agentbus/workflows/far.json": JSON.stringify(
        jsonShape("far", "video.dev"),
      ),
    });
    const outside = join(tmpdir(), `outside-${process.pid}.json`);
    writeFileSync(outside, JSON.stringify(jsonShape("linked")));
    symlinkSync(outside, join(repo, ".agentbus/workflows/linked.json"));

    const files = read(repo);
    expect(whyNot(files, "free")).toMatch(/adaptive/);
    expect(whyNot(files, "both")).toMatch(/`both.json` and `both\/`/);
    expect(files.filter((f) => f.name === "both")).toHaveLength(1);
    expect(whyNot(files, "big")).toMatch(/64 KB/);
    expect(whyNot(files, "named")).toMatch(/named `other`/);
    expect(whyNot(files, "far")).toMatch(/another plugin/);
    expect(whyNot(files, "linked")).toMatch(/leaves the plugin/);
    expect(draftOf(files, "one").name).toBe("audio.one");
  });

  it("does not follow folder links in circles", { timeout: 10_000 }, () => {
    const repo = pluginRepo();
    const small = join(repo, ".agentbus/workflows/small");
    for (const name of ["a", "b"]) symlinkSync(small, join(small, name));
    const files = read(repo);
    expect(whyNot(files, "small")).toMatch(/links back/);
    expect(draftOf(files, "one").name).toBe("audio.one");
  });

  it("resolves the names of the plugin's own shapes, and no core one", () => {
    const nests = (shape: string) => ({
      ...jsonShape("outer"),
      nodes: [
        { id: "do", kind: "workflow", shape, outcomes: ["done"] },
        { id: "end", kind: "end", name: "done", result: "success" },
      ],
    });
    const repo = pluginRepo();
    const shapeOf = (ref: string) => {
      write(repo, {
        ".agentbus/workflows/outer.json": JSON.stringify(nests(ref)),
      });
      return draftOf(read(repo), "outer").graph.nodes[0];
    };
    expect(shapeOf("one")).toMatchObject({ shape: "audio.one" });
    expect(shapeOf("dev-change")).toMatchObject({ shape: "dev-change" });
    expect(shapeOf("global:one")).toMatchObject({ shape: "global:one" });
  });

  it("offers only what `contributes.workflows` names, when it is there", () => {
    const repo = pluginRepo({
      ".agentbus/plugin.md":
        "---\nid: audio\nname: Audio\nversion: 1.0.0\ncontributes:\n  workflows: [one]\n---\nAudio.\n",
    });
    expect(read(repo).map((f) => f.name)).toEqual(["one"]);
  });

  it("reads one repo by its path, and no shapes of a plugin that does not load", () => {
    const reader = new FsPluginShapeReader();
    expect(reader.of(pluginRepo())?.plugin).toBe("audio");
    expect(reader.of(join(tmpdir(), "nothing-here"))).toBeNull();
  });
});
