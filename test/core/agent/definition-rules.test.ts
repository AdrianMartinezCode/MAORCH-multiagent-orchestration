import { describe, expect, it } from "vitest";
import {
  checkSubagentSkills,
  parseAgentConfig,
} from "../../../src/core/agent/domain/model/agent-config.ts";
import {
  checkPluginKeys,
  pluginDefaultWorkspace,
} from "../../../src/core/agent/domain/model/plugin-agent.ts";
import { readableWorkflows } from "../../../src/core/workflow/domain/model/resolve-workflow.ts";

const config = (data: object = {}) =>
  parseAgentConfig(
    { runner: "claude-cli", ...data },
    "agent.md",
    () => [],
    new Map(),
  );

describe("checkPluginKeys", () => {
  it("passes a plugin agent with no server-wide key", () => {
    expect(() => checkPluginKeys(config(), "agent.md", "p")).not.toThrow();
  });

  it("refuses manages_tasks", () => {
    expect(() =>
      checkPluginKeys(config({ manages_tasks: true }), "agent.md", "p"),
    ).toThrow(
      `agent.md: "manages_tasks" is not allowed in plugin 'p': it acts on the whole server`,
    );
  });

  it("refuses the devserver capability", () => {
    const with_ = {
      ...config(),
      capabilities: [{ name: "devserver", options: {} }],
    };
    expect(() => checkPluginKeys(with_, "agent.md", "p")).toThrow(
      "devserver is not allowed in plugin 'p'",
    );
  });
});

describe("pluginDefaultWorkspace", () => {
  it.each([
    ["an agent in a folder that names none", {}, "."],
    ["one with a workspace", { workspace: "a" }, undefined],
    ["one with workspaces", { workspaces: ["a"] }, undefined],
    ["a native one", { runner: "native" }, undefined],
  ])("for %s", (_name, data, expected) => {
    expect(pluginDefaultWorkspace(config(data))).toBe(expected);
  });
});

describe("checkSubagentSkills", () => {
  const def = { name: "s", description: "d", prompt: "", skills: ["a"] };

  it("passes skills the agent has", () => {
    expect(() => checkSubagentSkills(def, ["a", "b"], "s.md")).not.toThrow();
  });

  it("refuses one it has not", () => {
    expect(() => checkSubagentSkills(def, ["b"], "s.md")).toThrow(
      `s.md: "skills" 'a' is not one of the agent's skills`,
    );
  });
});

describe("readableWorkflows", () => {
  const agent = { kind: "agent", id: "x" } as const;
  const team = { kind: "team", id: "t" } as const;

  it("lists an agent's own, from its folder then its team's", () => {
    expect(readableWorkflows(agent, ["a"])).toEqual([
      { owners: [agent], name: "a", inPrompt: true },
    ]);
  });

  it.each([
    ["lead", true],
    ["member", false],
  ] as const)("gives a %s the team's too", (role, inPrompt) => {
    expect(
      readableWorkflows(agent, ["a"], { owner: team, role, names: ["b"] }),
    ).toEqual([
      { owners: [agent, team], name: "a", inPrompt: true },
      { owners: [team], name: "b", inPrompt },
    ]);
  });
});
