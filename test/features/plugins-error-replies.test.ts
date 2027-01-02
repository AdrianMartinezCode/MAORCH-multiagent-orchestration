// The exact error replies of the plugin route and of the outside sessions'
// plugin tools, pinned through the public entry points only, so a refactor of
// the feature cannot change them.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { systemClock } from "../clock.ts";
import { Harness } from "../harness.ts";
import { pluginRepo, tempHome } from "../plugins-repo.ts";
import { prolog } from "../prolog.ts";
import { createApp } from "../support/app.ts";
import { addExternal } from "../support/externals.ts";

const TOKEN = "page-token";
const BASE = "http://127.0.0.1:7777";

const NO_REGISTRY =
  "this server has no plugin registry (it runs without a database file); use the server started with `pnpm cli serve`";

let h: Harness;
let home: string;
let outside: string;
let dropHome: () => void;
let dropOutside: () => void;
let savedHome: string | undefined;
let token: string;

beforeEach(() => {
  h = new Harness();
  h.setup({ planner: [] });
  ({ home, drop: dropHome } = tempHome());
  ({ home: outside, drop: dropOutside } = tempHome());
  savedHome = process.env.HOME;
  process.env.HOME = home;
  token = addExternal(h.store.externals, "term").token;
});
afterEach(() => {
  if (savedHome === undefined) delete process.env.HOME;
  else process.env.HOME = savedHome;
  dropHome();
  dropOutside();
  h.cleanup();
});

const registryFile = () => join(h.root, "data", "plugins.json");

function appWith(pluginsFile?: string): Hono {
  const agentsDir = join(h.root, "agents");
  return createApp({
    ids: systemIds,
    clock: systemClock,
    store: h.store,
    agentsDir,
    token: TOKEN,
    port: 7777,
    ...(pluginsFile !== undefined && { pluginsFile }),
    ...prolog(agentsDir),
  });
}

/** One `tools/call` on /mcp/external: the reply's text and error flag. */
async function call(app: Hono, name: string, args: Record<string, unknown>) {
  const res = await app.request(`${BASE}/mcp/external`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  const { result } = (await res.json()) as {
    result: { content: { text: string }[]; isError?: boolean };
  };
  return {
    text: result.content[0]?.text ?? "",
    isError: result.isError === true,
  };
}

const refused = (message: string) => ({
  text: `error: ${message}`,
  isError: true,
});

/** A call to a server that has a registry. */
const registered = (name: string, args: Record<string, unknown>) =>
  call(appWith(registryFile()), name, args);

const getPlugins = (pluginsFile?: string) =>
  appWith(pluginsFile).request(`${BASE}/api/plugins`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });

describe("GET /api/plugins", () => {
  it("is an empty list when there is no registry file", async () => {
    const res = await getPlugins(registryFile());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ plugins: [] });
  });

  it("answers 500 with a message that starts with the path of an invalid registry file", async () => {
    mkdirSync(join(h.root, "data"), { recursive: true });
    writeFileSync(registryFile(), "{ not json");
    const res = await getPlugins(registryFile());
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(Object.keys(body)).toEqual(["error"]);
    expect(body.error.startsWith(`${registryFile()}: not valid JSON (`)).toBe(
      true,
    );
  });
});

describe("plugin tools of a server without a registry", () => {
  it.each([
    ["register_plugin", { repo: "/somewhere" }],
    ["unregister_plugin", { id: "audio" }],
    ["list_plugins", {}],
    ["validate_plugin", { id: "audio" }],
  ])("%s says there is no registry", async (name, args) => {
    expect(await call(appWith(), name, args)).toEqual(refused(NO_REGISTRY));
  });

  it("plugin_format still works", async () => {
    const reply = await call(appWith(), "plugin_format", {});
    expect(reply.isError).toBe(false);
  });

  it("scaffold_plugin still works", async () => {
    const repo = join(home, "new-repo");
    const reply = await call(appWith(), "scaffold_plugin", {
      repo,
      id: "demo",
    });
    expect(reply.isError).toBe(false);
    expect(JSON.parse(reply.text)).toMatchObject({ repo });
  });
});

describe("register_plugin refusals", () => {
  const register = (repo: string) => registered("register_plugin", { repo });

  /** `<parent>/bare`: a git repo with no `.agentbus/`, or a plain folder. */
  function folder(parent: string, opts: { git: boolean }): string {
    const dir = join(parent, "bare");
    mkdirSync(opts.git ? join(dir, ".git") : dir, { recursive: true });
    return dir;
  }

  it("refuses a relative path", async () => {
    expect(await register("some/repo")).toEqual(
      refused("repo must be an absolute path, got 'some/repo'"),
    );
  });

  it("refuses a folder that is not a git repo", async () => {
    const dir = folder(home, { git: false });
    expect(await register(dir)).toEqual(
      refused(`${dir} is not a git repo: only a git repo can be registered`),
    );
  });

  it("refuses a repo outside the home folder", async () => {
    const repo = pluginRepo(outside);
    expect(await register(repo)).toEqual(
      refused(
        `${repo} is outside the home folder: only a repo under ~ can be registered`,
      ),
    );
  });

  it("refuses a repo with no manifest", async () => {
    const dir = folder(home, { git: true });
    expect(await register(dir)).toEqual(
      refused(
        `${dir}/.agentbus/plugin.md not found: a plugin repo needs .agentbus/plugin.md`,
      ),
    );
  });

  it("refuses an id that is already registered", async () => {
    const first = pluginRepo(home);
    expect((await register(first)).isError).toBe(false);
    expect(await register(pluginRepo(home, "audio-copy"))).toEqual(
      refused(`a plugin with id 'audio' is already registered from ${first}`),
    );
  });
});

describe("unregister_plugin refusals", () => {
  it.each([
    ["an unknown id", { id: "ghost" }, "no plugin 'ghost'"],
    [
      "a force that is not a boolean",
      { id: "ghost", force: "yes" },
      "force must be true or false",
    ],
    ["a missing id", {}, "id is required and must be a non-empty string"],
  ])("refuses %s", async (_case, args, message) => {
    expect(await registered("unregister_plugin", args)).toEqual(
      refused(message),
    );
  });
});

describe("validate_plugin refusals", () => {
  it.each([
    [
      "both repo and id",
      { repo: "/r", id: "audio" },
      "give exactly one of repo or id",
    ],
    ["neither repo nor id", {}, "give exactly one of repo or id"],
    [
      "a relative repo",
      { repo: "some/repo" },
      "repo must be an absolute path, got 'some/repo'",
    ],
  ])("refuses %s", async (_case, args, message) => {
    expect(await registered("validate_plugin", args)).toEqual(refused(message));
  });
});

describe("scaffold_plugin refusals", () => {
  it.each([
    [
      "agents that are not a list",
      { repo: "/r", id: "demo", agents: "mixer" },
      "agents must be a list of strings",
    ],
    [
      "a relative repo",
      { repo: "some/repo", id: "demo" },
      "repo must be an absolute path, got 'some/repo'",
    ],
  ])("refuses %s", async (_case, args, message) => {
    expect(await registered("scaffold_plugin", args)).toEqual(refused(message));
  });
});
