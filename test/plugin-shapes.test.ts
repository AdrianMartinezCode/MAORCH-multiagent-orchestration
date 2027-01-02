// What a person sees of a plugin's workflows (w7-cutover.md, slice 7c):
// `pnpm cli plugins`, its `--json` form and `plugins validate`.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../src/main/cli-main.ts";
import { pluginRepo, write } from "./features/workflows/plugin-fixture.ts";
import { tempHome } from "./plugins-repo.ts";

let root: string;
let repo: string;
let dropHome: () => void;
let savedHome: string | undefined;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "plugin-shapes-cli-"));
  mkdirSync(join(root, "agents"), { recursive: true });
  write(root, {
    "agents/planner/agent.md":
      "---\nmodel: default\ncan_message: []\n---\nYou plan.\n",
  });
  const temp = tempHome();
  dropHome = temp.drop;
  savedHome = process.env.HOME;
  process.env.HOME = temp.home;
  repo = pluginRepo({ ".git/HEAD": "ref: refs/heads/main\n" }, temp.home);
});

afterEach(() => {
  process.env.HOME = savedHome;
  dropHome();
  for (const dir of [root, repo]) {
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  }
});

async function cli(...args: string[]) {
  const out: string[] = [];
  const code = await main(
    [
      ...args,
      "--db",
      join(root, "data", "agents.db"),
      "--agents",
      join(root, "agents"),
    ],
    { out: (l) => out.push(l), err: (l) => out.push(l) },
  );
  return { code, text: out.join("\n") };
}

describe("the workflows of a plugin as a person sees them", () => {
  it("validates both forms, with every problem and its place", async () => {
    write(repo, {
      ".agentbus/workflows/two.json": JSON.stringify({ name: "two" }),
    });
    const { code, text } = await cli("plugins", "validate", repo);

    expect(code).toBe(1);
    expect(text).toContain("workflow one: shape audio.one");
    expect(text).toContain("workflow master: shape audio.master");
    expect(text).toContain("workflow broken: no shape");
    expect(text).toMatch(/broken\.json \W*file\W*: It does not read as JSON/);
    expect(text).toMatch(/two\.json \W*graph\W*: `title` is missing/);
    expect(text).toMatch(/two\.json \W*graph\W*: `nodes` is missing/);
  });

  it("reports a folder that gives no shape", async () => {
    rmSync(join(repo, ".agentbus/workflows/broken.json"));
    write(repo, {
      ".agentbus/workflows/free/WORKFLOW.md":
        "---\nname: free\ndescription: Any way.\nkind: adaptive\n---\n",
    });
    const { code, text } = await cli("plugins", "validate", repo);

    expect(code, text).toBe(1);
    expect(text).toContain("workflow free: no shape");
    expect(text).toMatch(/free \W*kind\W*: An `adaptive` folder has no fixed/);
  });

  it("lists each shape of a registered plugin, or why there is none", async () => {
    const added = await cli("plugins", "add", repo);
    expect(added.code, added.text).toBe(0);
    const { text } = await cli("plugins");

    expect(text).toContain("workflow small: shape audio.small");
    expect(text).toMatch(/workflow broken: no shape: file: It does not read/);

    const json = JSON.parse((await cli("plugins", "--json")).text);
    expect(json.plugins[0].shapes).toContainEqual(
      expect.objectContaining({ name: "one", shape: "audio.one" }),
    );
    expect(json.plugins[0].shapes).toContainEqual(
      expect.objectContaining({ name: "broken", shape: null }),
    );
  });

  it("stores nothing by looking", async () => {
    await cli("plugins", "validate", repo);
    const { text } = await cli("workflows", "shapes");

    expect(text).not.toContain("audio.one");
  });
});
