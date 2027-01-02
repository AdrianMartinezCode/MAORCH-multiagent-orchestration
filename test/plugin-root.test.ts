// The root of a plugin (core today): where its definitions, its git repo and
// its server's own files are. One pure module builds it from an agents dir, so
// no other file derives a root with `dirname(agentsDir)` (ADR 0154).

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, expect, it } from "vitest";
import {
  corePluginRoot,
  DEFINITIONS_DIR,
  pluginRootOfAgent,
} from "../src/core/plugin/domain/model/plugin-root.ts";
import { entityDeps } from "../src/main/deps.ts";

const repo = join(import.meta.dirname, "..");
const only = (root: string) => ({
  definitionsDir: root,
  repoDir: root,
  serverRoot: root,
});

const tmp = mkdtempSync(join(tmpdir(), "plugin-root-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

it("corePluginRoot puts all three roots in the folder above the agents dir", () => {
  expect(corePluginRoot("/x/proj/agents")).toEqual(only("/x/proj"));
});

it("corePluginRoot resolves a relative agents dir against the working directory", () => {
  expect(corePluginRoot("agents")).toEqual(only(process.cwd()));
  expect(corePluginRoot("sub/agents")).toEqual(
    only(resolve(process.cwd(), "sub")),
  );
});

it("corePluginRoot ignores a trailing slash", () => {
  expect(corePluginRoot("/x/proj/agents/")).toEqual(only("/x/proj"));
});

it("pluginRootOfAgent gives the root of the agents dir the agent folder is in", () => {
  expect(pluginRootOfAgent("/x/proj/agents/builder")).toEqual(
    corePluginRoot("/x/proj/agents"),
  );
});

const nested = {
  definitionsDir: "/x/proj/agentbus",
  repoDir: "/x/proj",
  serverRoot: "/x/proj",
};

it("DEFINITIONS_DIR names the folder that may hold core's definitions", () => {
  expect(DEFINITIONS_DIR).toBe("agentbus");
});

it("corePluginRoot keeps the repo and server root above an agentbus folder", () => {
  expect(corePluginRoot("/x/proj/agentbus/agents")).toEqual(nested);
});

it("corePluginRoot reads a relative agentbus/agents from the working directory", () => {
  expect(corePluginRoot("agentbus/agents")).toEqual({
    definitionsDir: join(process.cwd(), "agentbus"),
    repoDir: process.cwd(),
    serverRoot: process.cwd(),
  });
});

it("corePluginRoot puts all three roots in a holding folder of another name", () => {
  expect(corePluginRoot("/x/defs/agents")).toEqual(only("/x/defs"));
});

it("pluginRootOfAgent gives the split roots for an agent under agentbus/agents", () => {
  expect(pluginRootOfAgent("/x/proj/agentbus/agents/a")).toEqual(nested);
});

it("the server's deps carry the core plugin root of its agents dir", () => {
  const agentsDir = join(tmp, "agents");
  mkdirSync(agentsDir);
  expect(entityDeps(agentsDir, []).projectRoot).toEqual(only(tmp));
});

it("only plugin-root.ts derives a root with dirname of an agents or agent dir", () => {
  const owner = "src/core/plugin/domain/model/plugin-root.ts";
  const pattern = /dirname\([^)]*(agentsDir|agentDir|spec\.dir|this\.dir)/;
  const offenders: string[] = [];
  for (const rel of readdirSync(join(repo, "src"), { recursive: true })) {
    const file = `src/${String(rel).replaceAll("\\", "/")}`;
    if (!file.endsWith(".ts") || file === owner) continue;
    readFileSync(join(repo, file), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (pattern.test(line)) offenders.push(`${file}:${i + 1}`);
      });
  }
  expect(offenders, "dirname of an agents dir outside plugin-root.ts").toEqual(
    [],
  );
});
