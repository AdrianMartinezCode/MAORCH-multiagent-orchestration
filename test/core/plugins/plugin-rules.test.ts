import { describe, expect, it } from "vitest";
import {
  MANAGES_PLUGINS,
  managesPlugins,
  type PluginsSpec,
  pluginsFacts,
} from "../../../src/features/plugins/domain/model/manages-plugins.ts";
import { pluginAgentsSection } from "../../../src/features/plugins/domain/model/plugin-agents-section.ts";
import { anAgentSpec } from "../fakes/an-agent-spec.ts";

const HINT =
  "You may hand a step to one of them when it fits better than a team member.";

const withKey = (value?: boolean): PluginsSpec => ({
  ...anAgentSpec(),
  ...(value !== undefined && { managesPlugins: value }),
});

const AGENTS = [
  { id: "audio.mixer", description: "Mixes tracks" },
  { id: "video.cutter", description: "Cuts clips" },
  { id: "audio.reviewer", description: "Reviews mixes" },
];

describe("MANAGES_PLUGINS", () => {
  it("is the boolean manages_plugins key", () => {
    expect(MANAGES_PLUGINS).toEqual({
      key: "manages_plugins",
      type: "boolean",
      specKey: "managesPlugins",
      coreOnly: true,
    });
  });
});

describe("managesPlugins", () => {
  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])("with the key %s is %s", (value, expected) => {
    expect(managesPlugins(withKey(value))).toBe(expected);
  });
});

describe("pluginsFacts", () => {
  it("is manages_plugins(Agent) for an agent with the key true", () => {
    expect(pluginsFacts(withKey(true))).toEqual([
      { name: "manages_plugins", args: ["worker"] },
    ]);
  });

  it.each([false, undefined])("is empty with the key %s", (value) => {
    expect(pluginsFacts(withKey(value))).toEqual([]);
  });
});

describe("pluginAgentsSection", () => {
  it("is empty with no agents", () => {
    expect(pluginAgentsSection(anAgentSpec(), [])).toBe("");
  });

  it("is empty for a plugin's own agent", () => {
    const spec = anAgentSpec({ plugin: "audio" });
    expect(pluginAgentsSection(spec, AGENTS)).toBe("");
  });

  it("has one section per plugin, listing its agents", () => {
    expect(pluginAgentsSection(anAgentSpec(), AGENTS)).toBe(
      [
        "## This workspace's plugin: audio",
        "- `audio.mixer`: Mixes tracks",
        "- `audio.reviewer`: Reviews mixes",
        "",
        "## This workspace's plugin: video",
        "- `video.cutter`: Cuts clips",
      ].join("\n"),
    );
  });

  it("ends each section with the hint for a team lead", () => {
    const spec = anAgentSpec({ teamRole: "lead" });
    expect(pluginAgentsSection(spec, AGENTS)).toBe(
      [
        "## This workspace's plugin: audio",
        "- `audio.mixer`: Mixes tracks",
        "- `audio.reviewer`: Reviews mixes",
        HINT,
        "",
        "## This workspace's plugin: video",
        "- `video.cutter`: Cuts clips",
        HINT,
      ].join("\n"),
    );
  });
});
