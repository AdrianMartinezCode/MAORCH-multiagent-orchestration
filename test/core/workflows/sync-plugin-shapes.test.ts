import { describe, expect, it } from "vitest";
import { defaultProblem } from "../../../src/features/workflows/domain/model/shape-access.ts";
import { resolveShape } from "../../../src/features/workflows/domain/model/shape-name.ts";
import {
  jsonShape,
  pluginRepo,
} from "../../features/workflows/plugin-fixture.ts";
import { InMemoryShapeRepository } from "../fakes/in-memory-shape.repository.ts";
import { pluginWorld } from "./support/plugin-shapes.ts";

const GOOD = ["audio.master", "audio.one", "audio.small"];
const ONE = ".agentbus/workflows/one.json";

const video = () =>
  pluginRepo({
    ".agentbus/plugin.md":
      "---\nid: video\nname: Video\nversion: 1.0.0\n---\nVideo.\n",
    ".agentbus/workflows/one.json": JSON.stringify(jsonShape("one", "builder")),
    ".agentbus/workflows/small/mix.md":
      "---\nname: mix\ndescription: Mix it.\norder: 2\n---\nMix.\n",
    ".agentbus/workflows/master/make.md":
      "---\nname: make\ndescription: M.\nrole: maker\nagent: builder\n---\nM.\n",
  });

describe("syncing the shapes of plugins", () => {
  it("stores each one as a shape of the plugin, and reports the broken one", () => {
    const w = pluginWorld();
    const done = w.run();

    expect(w.active()).toEqual(GOOD);
    expect(w.held("audio.one")).toMatchObject({
      scope: "plugin:audio",
      lifetime: "persistent",
      version: 1,
      origin: { kind: "plugin", id: "audio" },
      tainted: false,
    });
    expect(done.changes).toContainEqual({
      shape: "audio.one",
      change: "added",
    });
    expect(done.problems).toHaveLength(1);
    expect(done.problems[0]?.shape).toBe("audio.broken");
  });

  it("writes a new version only for a changed content", () => {
    const w = pluginWorld();
    w.run();
    expect(w.run().changes).toEqual([]);

    w.write({
      [ONE]: JSON.stringify({ ...jsonShape("one"), title: "Another" }),
    });
    expect(w.run().changes).toEqual([
      { shape: "audio.one", change: "new version" },
    ]);
    expect(w.held("audio.one")).toMatchObject({
      version: 2,
      title: "Another",
    });
  });

  it("archives a workflow that is gone and restores it with its versions", () => {
    const w = pluginWorld();
    w.run();
    const id = w.held("audio.one")?.id;

    w.remove(ONE);
    expect(w.run().changes).toEqual([
      { shape: "audio.one", change: "archived" },
    ]);
    expect(w.held("audio.one")?.status).toBe("archived");

    w.write({ [ONE]: JSON.stringify(jsonShape("one")) });
    expect(w.run().changes).toEqual([
      { shape: "audio.one", change: "restored" },
    ]);
    expect(w.held("audio.one")).toMatchObject({
      id,
      version: 1,
      status: "active",
    });
  });

  it("archives all of a plugin that is no longer loaded", () => {
    const w = pluginWorld();
    w.run();

    const [repo] = w.repos.splice(0);
    w.run();
    expect(w.active()).toEqual([]);

    w.repos.push(repo as string);
    w.run();
    expect(w.active()).toEqual(GOOD);
  });

  it("leaves a shape as it was while its file is broken", () => {
    const w = pluginWorld();
    w.run();
    w.write({ [ONE]: "{" });

    expect(w.run().changes).toEqual([]);
    expect(w.held("audio.one")).toMatchObject({
      status: "active",
      version: 1,
    });
  });

  it("stores no shape that fails the check, and says where", () => {
    const w = pluginWorld({
      [ONE]: JSON.stringify(jsonShape("one", "nobody")),
    });
    const { problems } = w.run();

    expect(w.held("audio.one")).toBeUndefined();
    expect(problems.find((p) => p.shape === "audio.one")?.problem).toMatch(
      /node do: .*nobody/,
    );
  });

  it("checks a shape that nests another of the plugin against it", () => {
    const w = pluginWorld({
      ".agentbus/workflows/outer.json": JSON.stringify({
        ...jsonShape("outer"),
        nodes: [
          { id: "do", kind: "workflow", shape: "one", outcomes: ["done"] },
          { id: "end", kind: "end", name: "done", result: "success" },
        ],
      }),
    });
    w.run();

    expect(w.active()).toContain("audio.outer");
  });

  it("hides no default and no shape of another plugin", () => {
    const w = pluginWorld();
    w.repos.push(video());
    w.run();

    const all = w.shapes.list();
    for (const name of ["audio.one", "video.one"]) {
      expect(resolveShape(name, all, null)).toMatchObject({
        shape: { name },
      });
    }
    expect(resolveShape("one", all, null)).toHaveProperty("problem");
  });

  it("goes on with the other plugins when one cannot be written", () => {
    const shapes = new InMemoryShapeRepository();
    const add = shapes.add.bind(shapes);
    shapes.add = (shape) => {
      if (shape.scope === "plugin:audio") throw new Error("disk full");
      add(shape);
    };
    const w = pluginWorld({}, shapes);
    w.repos.push(video());
    const { problems } = w.run();

    expect(w.active()).toContain("video.one");
    expect(problems).toContainEqual({
      shape: "audio.one",
      problem: "disk full",
    });
  });

  it("keeps a person from archiving a plugin's shape by hand", () => {
    const w = pluginWorld();
    w.run();
    const held = w.held("audio.one");

    expect(held && defaultProblem(held)).toMatch(/plugin `audio`/);
  });
});
