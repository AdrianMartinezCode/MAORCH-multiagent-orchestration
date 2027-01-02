// A rules folder that disappears while a server runs (a self-update can move
// folders away) fails closed: the gate keeps the last rules or is rules_error,
// and never allows a call that the rules deny.

import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { FsAgentFolderReader } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { PrologEngine } from "../src/adapters/out/swipl/engine.ts";
import type { Action } from "../src/core/gate/domain/model/action.ts";
import type { GateInput } from "../src/core/gate/domain/model/gate-input.ts";
import type { ActionPolicy } from "../src/core/gate/ports/out/action.policy.ts";
import { prologDeps } from "../src/main/deps.ts";
import { prolog, RULES_DIR } from "./prolog.ts";
import { ruleFixture } from "./rule-fixture.ts";

const fx = ruleFixture();

const edit: Action = {
  kind: "tool",
  tool: "Edit",
  input: { file_path: "a.ts" },
};
const delegate: Action = { kind: "create_task", agent: "builder", input: "x" };
// The fixture agents may only message `scout`.
const message: Action = { kind: "send_message", to: "lead", body: "x" };

const FROZEN = "restrict(tool(_, edit(_, _)), deny, frozen).\n";
const NO_EDIT = "uses(no_edit(x)).\n";
const NO_DELEGATION = "uses(no_delegation).\n";
const ALLOW = "allow edit_in_workspace/2";
const TEAM_FROZEN = "deny team:t:frozen";
const BROKEN = "deny rules_error/0";
const NOT_ALLOWED = expect.not.stringMatching(/^allow/);

// The global rules are a copy, at one path for the whole file: one rules folder
// per engine (see prolog.ts), and the real rules/ is never touched.
const tmp = mkdtempSync(join(tmpdir(), "missing-rules-"));
const RULES = join(tmp, "rules");
let moved = 0;

beforeEach(() => {
  rmSync(RULES, { recursive: true, force: true });
  cpSync(RULES_DIR, RULES, { recursive: true });
});
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const agentsDir = () => fx.dirs.agentsDir;
const teamsDir = () => fx.dirs.teamsDir;

const load = (agent: string) =>
  new FsAgentFolderReader({ dir: join(agentsDir(), agent) }).load();

/** Move `path` out of every definitions and rules folder; returns its restore. */
function moveAway(path: string): () => void {
  moved += 1;
  const away = join(tmp, "away", String(moved));
  mkdirSync(join(away, ".."), { recursive: true });
  renameSync(path, away);
  return () => renameSync(away, path);
}

/** `"<decision> <rule>"` from one gate, kept across the changes to its folders. */
const deciding =
  (gate: ActionPolicy) =>
  async (agent: string, spec: GateInput["spec"], action: Action = edit) => {
    const r = await gate.decide({
      agent,
      ...(spec && { spec }),
      action,
      workdir: join(fx.dirs.root, "work"),
    });
    return `${r.decision} ${r.rule}`;
  };

const keptGate = () =>
  deciding(prolog(agentsDir(), { teamsDir: teamsDir(), rulesDir: RULES }).gate);

/** The same over an engine that has consulted nothing, as at server start. */
const freshGate = async (rulesDir = RULES) =>
  deciding(
    prologDeps({
      engine: await PrologEngine.start(),
      rulesDir,
      agentsDir: agentsDir(),
      teamsDir: teamsDir(),
    }).gate,
  );

/**
 * One allowed call and three denied ones: a library rule of the team, one of an
 * agent, and a rule of rules/ itself.
 */
function libraryCalls() {
  fx.teamRules(NO_DELEGATION);
  fx.agentRules("other", NO_EDIT);
  const lead = load("lead");
  const builder = load("builder");
  const other = load("other");
  return async (decide: ReturnType<typeof deciding>) => [
    await decide("builder", builder),
    await decide("lead", lead, delegate),
    await decide("other", other),
    await decide("other", other, message),
  ];
}
const COMPLETE = [
  ALLOW,
  "deny team:t:no_delegation",
  "deny other:x",
  "deny can_message/2",
];
const ALL_BROKEN = COMPLETE.map(() => BROKEN);

describe("the whole rules/ folder gone after a load", () => {
  it("is rules_error for a call it allowed and one it denied, until restored", async () => {
    fx.teamRules(FROZEN);
    const builder = load("builder");
    const other = load("other");
    const decide = keptGate();
    const both = async () => [
      await decide("other", other),
      await decide("builder", builder),
    ];
    expect(await both()).toEqual([ALLOW, TEAM_FROZEN]);
    const restore = moveAway(RULES);
    expect(await both()).toEqual([BROKEN, BROKEN]);
    restore();
    expect(await both()).toEqual([ALLOW, TEAM_FROZEN]);
  });
});

describe("one folder of rules/ gone after a load", () => {
  it.each(["lib", "features", "core"])(
    "is rules_error for every call when rules/%s/ goes",
    async (folder) => {
      const calls = libraryCalls();
      const decide = keptGate();
      expect(await calls(decide)).toEqual(COMPLETE);
      moveAway(join(RULES, folder));
      expect(await calls(decide)).toEqual(ALL_BROKEN);
    },
  );

  it("gives the earlier decisions again when rules/lib/ is restored", async () => {
    const calls = libraryCalls();
    const decide = keptGate();
    expect(await calls(decide)).toEqual(COMPLETE);
    const restore = moveAway(join(RULES, "lib"));
    await calls(decide);
    restore();
    expect(await calls(decide)).toEqual(COMPLETE);
  });
});

describe("a rules folder that is not there at server start", () => {
  it("is rules_error for every call when the whole rules/ is missing", async () => {
    const calls = libraryCalls();
    const decide = await freshGate(join(fx.dirs.root, "no-rules"));
    expect(await calls(decide)).toEqual(ALL_BROKEN);
  });

  it("has three calls here that the complete rules deny", async () => {
    const calls = libraryCalls();
    expect(await calls(await freshGate())).toEqual(COMPLETE);
  });

  it.each(["core", "lib", "features"])(
    "allows no call the complete rules deny when rules/%s/ is missing",
    async (folder) => {
      const calls = libraryCalls();
      moveAway(join(RULES, folder));
      const [, ...denied] = await calls(await freshGate());
      expect(denied).toEqual([NOT_ALLOWED, NOT_ALLOWED, NOT_ALLOWED]);
    },
  );
});

describe("an agent's or team's folder gone while a turn holds its spec", () => {
  it("is rules_error when agents/builder/ goes whole, until restored", async () => {
    fx.agentRules("builder", FROZEN);
    const builder = load("builder");
    const decide = keptGate();
    expect(await decide("builder", builder)).toBe("deny builder:frozen");
    const restore = moveAway(join(agentsDir(), "builder"));
    expect(await decide("builder", builder)).toBe(BROKEN);
    restore();
    expect(await decide("builder", builder)).toBe("deny builder:frozen");
  });

  it("is rules_error when agent.md and rules/ go but the folder stays", async () => {
    // Files git does not track keep the folder after a self-update moves it.
    fx.agentRules("builder", FROZEN);
    const builder = load("builder");
    const decide = keptGate();
    expect(await decide("builder", builder)).toBe("deny builder:frozen");
    moveAway(join(agentsDir(), "builder", "agent.md"));
    moveAway(join(agentsDir(), "builder", "rules"));
    expect(await decide("builder", builder)).toBe(BROKEN);
  });

  it("is rules_error when the whole agents/ folder goes, until restored", async () => {
    fx.agentRules("builder", FROZEN);
    const builder = load("builder");
    const decide = keptGate();
    expect(await decide("builder", builder)).toBe("deny builder:frozen");
    const restore = moveAway(agentsDir());
    expect(await decide("builder", builder)).toBe(BROKEN);
    restore();
    expect(await decide("builder", builder)).toBe("deny builder:frozen");
  });

  it("is rules_error for its lead and member when teams/t/ goes whole", async () => {
    fx.teamRules(FROZEN);
    const lead = load("lead");
    const builder = load("builder");
    const decide = keptGate();
    const both = async () => [
      await decide("lead", lead),
      await decide("builder", builder),
    ];
    expect(await both()).toEqual([TEAM_FROZEN, TEAM_FROZEN]);
    moveAway(join(teamsDir(), "t"));
    expect(await both()).toEqual([BROKEN, BROKEN]);
  });

  it("is not allowed when a folder whose only restriction is agent.md rules: goes", async () => {
    fx.agentFile(
      "builder",
      "---\nrunner: claude-cli\nworkspace: repo\nbash: [git]\nrules:\n  - no_edit: {name: x}\n---\nWork.\n",
    );
    const builder = load("builder");
    // Its own engine: the generated file would outlive this test in a module.
    const decide = await freshGate();
    expect(await decide("builder", builder)).toBe("deny builder:x");
    moveAway(join(agentsDir(), "builder"));
    expect(await decide("builder", builder)).toEqual(NOT_ALLOWED);
  });
});

describe("folders whose absence is normal", () => {
  it("keeps an agent without rules/ allowed when another agent's folder goes", async () => {
    fx.agentRules("builder", FROZEN);
    const other = load("other");
    const decide = keptGate();
    expect(await decide("other", other)).toBe(ALLOW);
    moveAway(join(agentsDir(), "builder"));
    expect(await decide("other", other)).toBe(ALLOW);
  });

  it("keeps an agent without rules/ allowed when its own folder goes", async () => {
    const other = load("other");
    const decide = keptGate();
    expect(await decide("other", other)).toBe(ALLOW);
    moveAway(join(agentsDir(), "other"));
    expect(await decide("other", other)).toBe(ALLOW);
  });

  it("lifts the restriction when only agents/builder/rules/ is removed", async () => {
    fx.agentRules("builder", FROZEN);
    const builder = load("builder");
    const decide = keptGate();
    expect(await decide("builder", builder)).toBe("deny builder:frozen");
    rmSync(join(agentsDir(), "builder", "rules"), { recursive: true });
    expect(await decide("builder", builder)).toBe(ALLOW);
  });

  it("is no rules_error when one file of rules/features/ is deleted", async () => {
    fx.teamRules(FROZEN);
    const builder = load("builder");
    const other = load("other");
    const decide = keptGate();
    const both = async () => [
      await decide("other", other),
      await decide("builder", builder),
    ];
    expect(await both()).toEqual([ALLOW, TEAM_FROZEN]);
    // Not every file: see antigravity.pl, which other clauses there depend on.
    rmSync(join(RULES, "features", "evals.pl"));
    expect(await both()).toEqual([ALLOW, TEAM_FROZEN]);
  });
});
