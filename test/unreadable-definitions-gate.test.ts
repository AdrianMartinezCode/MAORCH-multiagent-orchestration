// A definition that cannot be read fails closed: an agent never acts with fewer
// rules because a file or a folder could not be read.

import {
  mkdirSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { FsAgentFolderReader } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { addAgentSources } from "../src/adapters/out/definitions/sources.ts";
import { loadTeams } from "../src/adapters/out/definitions/teams.ts";
import type { Action } from "../src/core/gate/domain/model/action.ts";
import type { GateInput } from "../src/core/gate/domain/model/gate-input.ts";
import type { Sources } from "../src/core/schedule/domain/model/event-sources.ts";
import { prolog } from "./prolog.ts";
import { ruleFixture } from "./rule-fixture.ts";

const fx = ruleFixture();

const edit: Action = {
  kind: "tool",
  tool: "Edit",
  input: { file_path: "a.ts" },
};
const FROZEN = "restrict(tool(_, edit(_, _)), deny, frozen).\n";
const ALLOW = "allow edit_in_workspace/2";
const TEAM_FROZEN = "deny team:t:frozen";
const BROKEN = "deny rules_error/0";
const CORE = ["lead", "builder", "other"];

const GOOD_AGENT =
  "---\nrunner: claude-cli\nworkspace: repo\nbash: [git]\n---\nWork.\n";

const agentsDir = () => fx.dirs.agentsDir;
const teamsDir = () => fx.dirs.teamsDir;

const load = (agent: string) =>
  new FsAgentFolderReader({ dir: join(agentsDir(), agent) }).load();

// `fx.decide` loads the spec at decision time; here it is loaded before the
// files break, as for a turn that is already running.
const decide = async (agent: string, spec: GateInput["spec"]) => {
  const { gate } = prolog(agentsDir(), { teamsDir: teamsDir() });
  const r = await gate.decide({
    agent,
    ...(spec && { spec }),
    action: edit,
    workdir: join(fx.dirs.root, "work"),
  });
  return `${r.decision} ${r.rule}`;
};

/** Put a symlink to itself at `path`: any stat of it is ELOOP. */
function loop(path: string): void {
  rmSync(path, { recursive: true, force: true });
  mkdirSync(join(path, ".."), { recursive: true });
  symlinkSync(path, path);
}

function regularFile(path: string): void {
  rmSync(path, { recursive: true, force: true });
  writeFileSync(path, "not a folder\n");
}

beforeEach(() => fx.teamRules(FROZEN));

describe("a teams/ folder that exists but cannot be read", () => {
  const cases = [
    ["is a regular file", regularFile],
    ["is a symlink to itself", loop],
  ] as const;

  it.each(cases)(
    "is rules_error for every core agent when it %s",
    async (_name, breakIt) => {
      const specs = CORE.map((id) => [id, load(id)] as const);
      breakIt(teamsDir());
      for (const [id, spec] of specs) {
        expect([id, await decide(id, spec)]).toEqual([id, BROKEN]);
      }
    },
  );

  it.each(cases)(
    "never denies the human when it %s",
    async (_name, breakIt) => {
      const spec = load("other");
      breakIt(teamsDir());
      expect(await decide("human", spec)).toBe("allow human_any/0");
    },
  );

  it.each(cases)(
    "is listed as broken by loadTeams when it %s",
    (_name, breakIt) => {
      breakIt(teamsDir());
      expect(loadTeams(agentsDir(), teamsDir()).broken).toHaveLength(1);
    },
  );

  it("is not listed as broken by loadTeams when it is missing", () => {
    rmSync(teamsDir(), { recursive: true });
    expect(loadTeams(agentsDir(), teamsDir()).broken ?? []).toEqual([]);
  });
});

describe("a team that cannot be stat'ed", () => {
  it("is rules_error for its lead and member", async () => {
    const lead = load("lead");
    const builder = load("builder");
    loop(join(teamsDir(), "t", "team.md"));
    expect(await decide("lead", lead)).toBe(BROKEN);
    expect(await decide("builder", builder)).toBe(BROKEN);
  });
});

describe("an agent's folder part that cannot be stat'ed", () => {
  it("is rules_error for the agent, not taken as no rules", async () => {
    const builder = load("builder");
    const other = load("other");
    loop(join(agentsDir(), "builder", "rules"));
    expect(await decide("builder", builder)).toBe(BROKEN);
    expect(await decide("other", other)).toBe(ALLOW);
  });
});

describe("an agent.md that breaks while its agent's turn runs", () => {
  it.each([
    ["frontmatter never closed", "---\nrunner: claude-cli\nworkspace: repo\n"],
    ["frontmatter that is not a mapping", "---\n- a\n---\nWork.\n"],
  ])(
    "with %s is rules_error for that agent only, until fixed",
    async (_name, text) => {
      const lead = load("lead");
      const builder = load("builder");
      const other = load("other");
      fx.agentFile("builder", text);
      expect(await decide("builder", builder)).toBe(BROKEN);
      expect(await decide("lead", lead)).toBe(TEAM_FROZEN);
      expect(await decide("other", other)).toBe(ALLOW);
      fx.agentFile("builder", GOOD_AGENT);
      expect(await decide("builder", builder)).toBe(TEAM_FROZEN);
    },
  );

  it("replaced by a symlink to itself is rules_error for that agent", async () => {
    const builder = load("builder");
    const other = load("other");
    loop(join(agentsDir(), "builder", "agent.md"));
    expect(await decide("builder", builder)).toBe(BROKEN);
    expect(await decide("other", other)).toBe(ALLOW);
  });
});

describe("an agents/ folder that cannot be listed", () => {
  it("is rules_error for every decision, the human's too", async () => {
    const spec = load("other");
    regularFile(agentsDir());
    expect(await decide("other", spec)).toBe(BROKEN);
    expect(await decide("human", spec)).toBe(BROKEN);
  });
});

describe("addAgentSources over an agents folder", () => {
  const none = (): Sources => ({
    webhooks: new Map(),
    schedules: [],
    errors: [],
  });

  it("reports one that cannot be read, with its path and the real message", () => {
    const path = join(fx.dirs.root, "not-a-folder");
    regularFile(path);
    let message = "";
    try {
      readdirSync(path);
    } catch (err) {
      message = (err as Error).message;
    }
    const { errors } = addAgentSources(none(), path, {});
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(path);
    expect(errors[0]).toContain(message);
  });

  it("reports nothing for a missing one", () => {
    const absent = join(fx.dirs.root, "absent");
    const { errors } = addAgentSources(none(), absent, {});
    expect(errors).toEqual([]);
  });
});
