// A project whose definitions live in `agentbus/`: agents, teams, shared, rules,
// config and user are read from there; workspaces and data/ stay at the repo root.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { loadAllSpecs } from "../src/adapters/out/definitions/agents.ts";
import { specsSignature } from "../src/adapters/out/definitions/spec-cache.ts";
import { defaultWorktreesDir } from "../src/adapters/out/git/worktrees-dir.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { PrologRules } from "../src/adapters/out/swipl/rules.ts";
import { ExplainActionQuery } from "../src/core/gate/queries/explain-action/explain-action.query.ts";
import { startExplainer } from "../src/main/deps.ts";
import { diskPluginSource } from "../src/main/plugin-root.module.ts";
import { stackCore } from "../src/main/stack-core.ts";
import { engine, RULES_DIR } from "./prolog.ts";

const temps: string[] = [];
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

const temp = (prefix: string) => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

const write = (file: string, text: string) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

const agentMd = (extra = "") =>
  `---\nname: X\ndescription: An agent.\nrunner: claude-sdk\nmodel: sonnet\nworkspace: .\ncan_message: []\n${extra}---\nYou are x.\n`;

const USER_TEXT = "The human likes short answers.";

function project() {
  const root = temp("definitions-folder-");
  const defs = join(root, "agentbus");
  const agents = join(defs, "agents");
  write(join(agents, "a", "agent.md"), agentMd("skills: ['shared:s']\n"));
  write(
    join(defs, "teams", "t", "team.md"),
    "---\nname: Crew\ndescription: A crew.\nlead: a\nmembers: []\n---\nA crew.\n",
  );
  write(
    join(defs, "shared", "skills", "s", "SKILL.md"),
    "---\nname: s\ndescription: Shared.\n---\nDo it.\n",
  );
  cpSync(RULES_DIR, join(defs, "rules"), { recursive: true });
  write(
    join(defs, "config", "events.json"),
    JSON.stringify({
      schedules: { tick: { to: "a", body: "hi", every: "1d" } },
    }),
  );
  write(join(defs, "user", "USER.md"), USER_TEXT);
  mkdirSync(join(root, "data"));
  return { root, defs, agents };
}

/** A plugin repo of its own, away from the project, with one agent `b`. */
function pluginRepo(extra = "") {
  const repo = temp("definitions-folder-plugin-");
  const defs = join(repo, ".agentbus");
  write(
    join(defs, "plugin.md"),
    "---\nid: p\nname: P\nversion: 1.0.0\ndescription: A plugin.\n---\n",
  );
  write(join(defs, "agents", "b", "agent.md"), agentMd(extra));
  return { repo, defs };
}

describe("a project with its definitions in agentbus/", () => {
  it("loads an agent with the repo as workspace, and the user text, team and shared skill from agentbus/", () => {
    const p = project();
    const [spec] = loadAllSpecs(p.agents, []);
    expect(spec).toMatchObject({
      id: "a",
      workspace: p.root,
      user: USER_TEXT,
      team: "t",
      skills: [{ name: "shared:s", description: "Shared." }],
    });
  });

  it("explains an action with the rules in agentbus/rules", async () => {
    const p = project();
    const file = join(p.defs, "rules", "core", "gate.pl");
    const first = "decide_rule(human, _, allow, 'human_any/0') :- !.\n";
    const text = readFileSync(file, "utf8");
    if (!text.includes(first)) throw new Error("gate.pl changed: update test");
    const mine = "decide_rule(a, _, deny, 'two_roots/0') :- !.";
    writeFileSync(file, text.replace(first, `${first}${mine}\n`));
    const explain = await startExplainer(p.agents);
    const found = await explain.execute(
      new ExplainActionQuery({ agent: "a", action: "turn" }),
    );
    expect(found).toMatchObject({ decision: "deny", rule: "two_roots/0" });
  });

  it("keeps worktrees in the repo's data folder", () => {
    const p = project();
    expect(defaultWorktreesDir(p.agents)).toBe(
      join(p.root, "data", "worktrees"),
    );
  });

  it("changes the specs signature when agentbus/user/USER.md changes", () => {
    const p = project();
    const sign = () => specsSignature(p.agents, [], join(p.root, "memory")).sig;
    const old = sign();
    writeFileSync(join(p.defs, "user", "USER.md"), "Something else entirely.");
    expect(sign()).not.toBe(old);
  });

  it("gives a plugin's agent core's agentbus/user/USER.md", () => {
    const p = project();
    const plugin = pluginRepo();
    const specs = loadAllSpecs(p.agents, [
      { definitionsDir: plugin.defs, repoDir: plugin.repo, serverRoot: p.root },
    ]);
    expect(specs.find((s) => s.id === "p.b")?.user).toBe(USER_TEXT);
  });

  it("consults the rules again when the repo's data/plugins.json appears", () => {
    const p = project();
    const rules = new PrologRules(engine, join(p.defs, "rules"));
    rules.load();
    const consult = vi.spyOn(engine, "consult");
    rules.load();
    expect(consult).not.toHaveBeenCalled();
    write(join(p.root, "data", "plugins.json"), '{"plugins":[]}');
    rules.load();
    expect(consult).toHaveBeenCalledTimes(1);
    consult.mockRestore();
  });

  it("reads the events config from agentbus/config by default", async () => {
    const p = project();
    const store = new SqliteDatabase(join(p.root, "data", "agents.db"));
    const core = await stackCore({
      store,
      agentsDir: p.agents,
      port: 0,
      env: {},
      warn: () => {},
    });
    expect(core.sources.schedules.map((s) => s.name)).toEqual(["tick"]);
    store.close();
  });

  it("validates a plugin agent that lists a core shared skill against core's agentbus/", () => {
    const p = project();
    const plugin = pluginRepo("skills: ['shared:s']\n");
    const found = diskPluginSource(p.agents).inspect(plugin.repo, p.root, "");
    expect(found.errors).toEqual([]);
    expect(found.agents).toEqual(["p.b"]);
  });
});
