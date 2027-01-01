// "Inside" is by path segment: `..data` is a folder name, `..` leaves.
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { definitionFolders } from "../../../src/adapters/out/definitions/definition-folders.ts";
import { BadWorkspaceError } from "../../../src/features/plugins/domain/errors/bad-workspace.error.ts";
import { workspacesIn } from "../../../src/features/plugins/domain/model/plugin.ts";

const serverRoot = join(import.meta.dirname, "..", "..", "..");
const FIXTURE = join(serverRoot, "test", "fixtures", "plugins", "audio");

const tmp = mkdtempSync(join(tmpdir(), "plugin-inside-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const repo = join(tmp, "audio");
cpSync(FIXTURE, repo, { recursive: true });
const definitionsDir = join(repo, ".agentbus");
const coreAgents = join(tmp, "core", "agents");
mkdirSync(coreAgents, { recursive: true });

describe("workspacesIn", () => {
  const REPO = "/home/u/repo";

  it.each(["..", "../x", "a/../..", "/home/u/other", "/home/u/repo-x"])(
    "refuses '%s', outside the repo",
    (w) => {
      expect(() => workspacesIn(REPO, [w])).toThrow(BadWorkspaceError);
    },
  );

  it.each([
    [".", "/home/u/repo"],
    ["a", "/home/u/repo/a"],
    ["..data", "/home/u/repo/..data"],
    ["/home/u/repo/sub", "/home/u/repo/sub"],
  ])("accepts '%s' as %s", (w, resolved) => {
    expect(workspacesIn(REPO, [w])).toEqual([resolved]);
  });
});

describe("definitionFolders().ownerOf", () => {
  const { ownerOf } = definitionFolders(coreAgents, [
    { definitionsDir, repoDir: repo, serverRoot },
  ]);

  it.each([".agentbus/..data/wf", ".agentbus/workflows/w"])(
    "gives '%s' to the plugin",
    (path) => {
      const owner = ownerOf(`${repo}/${path}`);
      expect(owner.scope?.id).toBe("audio");
      expect(owner.agentsDir).toBe(join(definitionsDir, "agents"));
    },
  );

  it.each([".agentbus", "other", ".agentbus/../x"])(
    "leaves '%s' to core",
    (path) => {
      expect(ownerOf(`${repo}/${path}`)).toEqual({ agentsDir: coreAgents });
    },
  );
});
