// Beside the shapes, a plugin's agents and folder workflows load as they did.
import { describe, expect, it } from "vitest";
import { loadAllSpecs } from "../../../src/adapters/out/definitions/agents.ts";
import { pluginRepo, rootOf } from "./plugin-fixture.ts";

const dev = (names: string) =>
  `---\nid: dev\nname: dev\ndescription: The dev.\nmodel: sonnet\nworkflows: [${names}]\n---\nWork.\n`;

const load = (names: string) => {
  const repo = pluginRepo({ ".agentbus/agents/dev/agent.md": dev(names) });
  return loadAllSpecs("agents", [rootOf(repo)]).find(
    (s) => s.id === "audio.dev",
  );
};

describe("a plugin with both forms", () => {
  it("offers an agent the folder workflows it names, as before", () => {
    expect(load("small, master")?.workflows?.map((w) => w.name)).toEqual([
      "audio.small",
      "audio.master",
    ]);
  });

  it("loads an agent that names a shape written only as `.json`", () => {
    expect(load("one, small")?.workflows?.map((w) => w.name)).toEqual([
      "audio.small",
    ]);
  });

  it("still leaves out an agent that names what is not there", () => {
    expect(load("nothing")).toBeUndefined();
  });
});
