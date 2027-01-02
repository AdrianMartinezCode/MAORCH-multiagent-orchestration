// Plugin ids (ADR 0154, step E1b): a plugin's entities are `<plugin>.<name>`,
// core's stay bare, and short names in a plugin's frontmatter resolve to the
// plugin first, then to core. One test per id kind of the plan's Id checks table.

import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { addAgentSources } from "../src/adapters/out/definitions/sources.ts";
import type { PluginRoot } from "../src/core/plugin/domain/model/plugin-root.ts";
import {
  parseSources,
  type Sources,
  splitEventName,
} from "../src/core/schedule/domain/model/event-sources.ts";
import { FsPluginShapeReader } from "../src/features/workflows/adapters/out/fs/fs-plugin-shape.reader.ts";
import { prologDeps } from "../src/main/deps.ts";
import { engine, RULES_DIR } from "./prolog.ts";
import { fsProject } from "./support/agents.ts";

const repo = join(import.meta.dirname, "..");
const FIXTURE = join(import.meta.dirname, "fixtures", "plugins", "audio");

const tmp = mkdtempSync(join(tmpdir(), "plugin-ids-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function put(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** A core project with the given agent ids, each a tiny agent; returns its agents dir. */
function coreProject(name: string, ...ids: string[]): string {
  const agentsDir = join(tmp, name, "agents");
  for (const id of ids.length > 0 ? ids : ["base"]) {
    put(
      join(agentsDir, id, "agent.md"),
      `---\nname: ${id}\ndescription: A tiny core agent.\nrunner: claude-sdk\nmodel: sonnet\nworkspace: .\ncan_message: []\n---\nYou are ${id}.\n`,
    );
  }
  return agentsDir;
}

/** A copy of the audio fixture with `files` (paths below `.agentbus/`) written over it. */
function plugin(name: string, files: Record<string, string> = {}): PluginRoot {
  const repoDir = join(tmp, name);
  cpSync(FIXTURE, repoDir, { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    put(join(repoDir, ".agentbus", path), text);
  }
  return {
    definitionsDir: join(repoDir, ".agentbus"),
    repoDir,
    serverRoot: repo,
  };
}

const agentMd = (extra = "") =>
  `---\nname: X\ndescription: d\nrunner: claude-sdk\nmodel: sonnet\nworkspace: .\ncan_message: []\n${extra}---\nBody.\n`;

describe("agent ids", () => {
  const root = plugin("ids");
  const defs = fsProject(coreProject("ids-core"), [root]);

  it("gives a plugin agent <plugin>.<name> and leaves core's bare", () => {
    expect(
      defs.agents
        .all()
        .map((s) => s.id)
        .sort(),
    ).toEqual(["audio.mixer", "audio.reviewer", "base"]);
  });

  it("finds a plugin agent by its dotted id only", () => {
    expect(defs.agents.has("audio.mixer")).toBe(true);
    expect(defs.agents.has("mixer")).toBe(false);
    expect(defs.agents.has("audio.nobody")).toBe(false);
    expect(defs.agents.has("other.mixer")).toBe(false);
    expect(defs.agents.find("audio.mixer")?.id).toBe("audio.mixer");
    expect(defs.agents.find("mixer")).toBeNull();
    expect(defs.agents.find("base")?.id).toBe("base");
  });

  it("keeps a plugin mixer and a core mixer apart", () => {
    const both = fsProject(coreProject("collide", "mixer"), [root]);
    expect(both.agents.all().map((s) => s.id)).toEqual([
      "mixer",
      "audio.mixer",
      "audio.reviewer",
    ]);
    expect(both.agents.find("mixer")?.dir).toBe(
      join(tmp, "collide", "agents", "mixer"),
    );
    expect(both.agents.find("audio.mixer")?.dir).toBe(
      join(root.definitionsDir, "agents", "mixer"),
    );
  });

  it("resolves can_message to the plugin first, then core", () => {
    const withCore = plugin("msg", {
      "agents/mixer/agent.md": agentMd("").replace(
        "can_message: []",
        "can_message: [reviewer, base]",
      ),
    });
    const d = fsProject(coreProject("msg-core"), [withCore]);
    expect(d.agents.find("audio.mixer")?.canMessage).toEqual([
      "audio.reviewer",
      "base",
    ]);
  });
});

describe("team lead and members", () => {
  it("has the plugin team as audio.dev with dotted lead and members", () => {
    const d = fsProject(coreProject("t1"), [plugin("team1")]);
    const { teams, errors } = d.teams.all();
    expect(errors).toEqual([]);
    expect(teams.map((t) => t.id)).toEqual(["audio.dev"]);
    expect(teams[0]?.lead).toBe("audio.mixer");
    expect(teams[0]?.members).toEqual(["audio.mixer", "audio.reviewer"]);
    expect(d.agents.find("audio.mixer")).toMatchObject({
      team: "audio.dev",
      teamRole: "lead",
    });
    expect(d.agents.find("audio.reviewer")).toMatchObject({
      team: "audio.dev",
      teamRole: "member",
    });
  });

  it("accepts the dotted form as lead and member", () => {
    const d = fsProject(coreProject("t2"), [
      plugin("team2", {
        "teams/dev/team.md":
          "---\nname: Dev\ndescription: d\nlead: audio.mixer\nmembers: [audio.reviewer]\n---\nCharter.\n",
      }),
    ]);
    const { teams, errors } = d.teams.all();
    expect(errors).toEqual([]);
    expect(teams[0]?.members).toEqual(["audio.mixer", "audio.reviewer"]);
  });

  it("rejects a member that is nowhere", () => {
    const d = fsProject(coreProject("t3"), [
      plugin("team3", {
        "teams/dev/team.md":
          "---\nname: Dev\ndescription: d\nlead: mixer\nmembers: [nobody]\n---\nCharter.\n",
      }),
    ]);
    const [error] = d.teams.all().errors;
    expect(error?.field).toBe("members");
  });

  it("keeps a team folder name plain", () => {
    const d = fsProject(coreProject("t4"), [
      plugin("team4", {
        "teams/audio.dev/team.md":
          "---\nname: Dev\ndescription: d\nlead: mixer\n---\nCharter.\n",
      }),
    ]);
    expect(
      d.teams.all().errors.some((e) => e.file?.includes("audio.dev")),
    ).toBe(true);
  });
});

describe("workflow names and a step's agent:", () => {
  const stepFile = (agent: string) =>
    `---\nname: review\ndescription: Review it\nagent: ${agent}\n---\nReview.\n`;
  /** The shape of the folder `change`, whose one step names `agent`. */
  const shapeOf = (name: string, agent: string) => {
    const root = plugin(name, {
      "workflows/change/review.md": stepFile(agent),
    });
    const core = coreProject(`${name}-core`);
    return new FsPluginShapeReader([root], core).all()[0]?.files[0];
  };
  const brief = (agent: string) => ({
    ref: "audio.change",
    draft: {
      graph: {
        nodes: [
          { instructions: `Hand this step to \`${agent}\`.\n\nReview.` },
          {},
        ],
      },
    },
  });

  it("recommends the team's workflow to its members, as it is written", () => {
    const d = fsProject(coreProject("w2"), [plugin("wf2")]);
    expect(d.agents.find("audio.mixer")?.workflows).toEqual([
      { name: "change", from: "team" },
    ]);
  });

  it.each([
    ["reviewer", "audio.reviewer"],
    ["audio.reviewer", "audio.reviewer"],
    ["base", "base"],
  ])("reads the step agent %s as %s", (agent, id) => {
    expect(shapeOf(`wf-step-${agent}`, agent)).toMatchObject(brief(id));
  });

  it("makes no shape when a step's agent is nowhere", () => {
    expect(shapeOf("wf-none", "audio.nobody")).toMatchObject({
      problems: [
        { at: "file", problem: expect.stringContaining("audio.nobody") },
      ],
    });
  });
});

describe("event to and names", () => {
  const empty = (): Sources => ({
    webhooks: new Map(),
    schedules: [],
    errors: [],
  });

  it("accepts a dotted agent id as a schedule's and a webhook's to", () => {
    const sources = empty();
    parseSources(
      {
        schedules: {
          tick: { to: "audio.mixer", body: "go", every: "1h" },
        },
        webhooks: { ping: { to: "audio.mixer", secretEnv: "S" } },
      },
      "config/events.json",
      { S: "secret" },
      sources,
    );
    expect(sources.errors).toEqual([]);
    expect(sources.schedules.map((s) => s.to)).toEqual(["audio.mixer"]);
    expect(sources.webhooks.get("ping")?.to).toBe("audio.mixer");
  });

  it("keeps an event name plain", () => {
    const sources = empty();
    parseSources(
      { schedules: { "a.b": { to: "base", body: "go", every: "1h" } } },
      "config/events.json",
      {},
      sources,
    );
    expect(sources.schedules).toEqual([]);
    expect(sources.errors[0]).toContain("name must be");
  });

  it("names a plugin agent's event <plugin>.<agent>.<name> and splits it back", () => {
    const root = plugin("ev", {
      "agents/mixer/events.json": JSON.stringify({
        schedules: { tick: { body: "go", every: "1h" } },
      }),
    });
    const sources = addAgentSources(
      empty(),
      join(root.definitionsDir, "agents"),
      {},
      "audio",
    );
    expect(sources.errors).toEqual([]);
    expect(sources.schedules).toHaveLength(1);
    const [tick] = sources.schedules;
    expect(tick).toMatchObject({ name: "audio.mixer.tick", to: "audio.mixer" });
    expect(splitEventName("audio.mixer.tick")).toEqual({
      agent: "audio.mixer",
      name: "tick",
    });
    expect(splitEventName("mixer.tick")).toEqual({
      agent: "mixer",
      name: "tick",
    });
  });

  it("leaves a core agent's event as <agent>.<name>", () => {
    const agentsDir = coreProject("ev-core", "base");
    put(
      join(agentsDir, "base", "events.json"),
      JSON.stringify({ schedules: { tick: { body: "go", every: "1h" } } }),
    );
    const sources = addAgentSources(empty(), agentsDir, {});
    expect(sources.schedules[0]).toMatchObject({
      name: "base.tick",
      to: "base",
    });
  });
});

describe("the gate over dotted ids", () => {
  it("knows who a plugin agent can reach and decides its messages", async () => {
    const root = plugin("gate");
    const agentsDir = coreProject("gate-core");
    const deps = prologDeps({
      engine,
      rulesDir: RULES_DIR,
      agentsDir,
      plugins: [root],
    });
    expect(deps.reachReader.messages()["audio.mixer"]).toEqual([
      "audio.reviewer",
    ]);
    const spec = fsProject(agentsDir, [root]).agents.find("audio.mixer");
    expect(spec).not.toBeNull();
    const result = await deps.gate.decide({
      agent: "audio.mixer",
      ...(spec && { spec }),
      action: { kind: "send_message", to: "audio.reviewer", body: "hi" },
    });
    expect(result).toEqual({ decision: "allow", rule: "can_message/2" });
  });
});
