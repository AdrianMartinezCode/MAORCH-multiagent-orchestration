import { describe, expect, it } from "vitest";
import { ReadPluginShapesQuery } from "../../../src/features/workflows/queries/read-plugin-shapes/read-plugin-shapes.query.ts";
import { jsonShape } from "../../features/workflows/plugin-fixture.ts";
import { pluginWorld } from "./support/plugin-shapes.ts";

describe("reading the shapes of plugins", () => {
  const w = () =>
    pluginWorld({
      ".agentbus/workflows/one.json": JSON.stringify(
        jsonShape("one", "nobody"),
      ),
    });

  it("answers each workflow of a repo with its shape or why not, and stores nothing", () => {
    const world = w();
    const [read] = world.read.execute(new ReadPluginShapesQuery(world.repo));

    expect(read?.plugin).toBe("audio");
    expect(
      read?.files.map((f) => [f.ref, "draft" in f ? "shape" : "none"]),
    ).toEqual([
      ["audio.broken", "none"],
      ["audio.master", "shape"],
      ["audio.one", "none"],
      ["audio.small", "shape"],
    ]);
    expect(world.shapes.list()).toEqual([]);
  });

  it("answers every loaded plugin without a repo", () => {
    expect(w().read.execute(new ReadPluginShapesQuery())).toHaveLength(1);
  });
});
