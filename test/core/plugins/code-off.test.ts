// A trust error is marked `code: "code_off"`; `codeOff` reads the mark, not the
// text, and `plugins list` does not show the mark.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { pluginCodeHash } from "../../../src/adapters/out/definitions/plugin-code.ts";
import { snapshotPluginCode } from "../../../src/adapters/out/definitions/plugin-snapshot.ts";
import type { PluginRoot } from "../../../src/core/plugin/domain/model/plugin-root.ts";
import { FsPluginSourceReader } from "../../../src/features/plugins/adapters/out/fs/fs-plugin-source.reader.ts";
import type { PluginIssue } from "../../../src/features/plugins/domain/model/inspection.ts";
import {
  codeOffIds,
  pluginView,
} from "../../../src/features/plugins/domain/model/plugin-view.ts";
import { validationOf } from "../../../src/features/plugins/domain/model/validation.ts";
import { anEntry } from "./fakes.ts";

const serverRoot = join(import.meta.dirname, "..", "..", "..");
const FIXTURE = join(serverRoot, "test", "fixtures", "plugins", "audio");

const tmp = mkdtempSync(join(tmpdir(), "plugin-code-off-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const UNTRUSTED =
  "its code is not trusted: run `plugins trust audio` after reading it";
const STALE =
  "its code changed since it was trusted (stale hash): read it and run `plugins trust audio` again";
const WRONG_HASH = "0".repeat(64);

let n = 0;
function put(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** A copy of the audio fixture with the code agent `x`. */
function pluginRepo(): PluginRoot {
  const repoDir = join(tmp, `audio-${n++}`);
  cpSync(FIXTURE, repoDir, { recursive: true });
  const definitionsDir = join(repoDir, ".agentbus");
  put(
    join(definitionsDir, "agents", "x", "agent.md"),
    "---\nname: X\ndescription: d\nrunner: claude-sdk\nmodel: sonnet\ncan_message: []\n---\nBody.\n",
  );
  put(
    join(definitionsDir, "agents", "x", "agent.ts"),
    "export default { tools: [] };\n",
  );
  return { definitionsDir, repoDir, serverRoot: tmp };
}

const source = new FsPluginSourceReader({ home: tmp });
const inspect = (root: PluginRoot, hash: string) =>
  source.inspect(root.repoDir, serverRoot, hash);

const agentTs = (root: PluginRoot) =>
  join(root.definitionsDir, "agents", "x", "agent.ts");

const codeOf = (issue: PluginIssue | undefined): unknown =>
  (issue as { code?: unknown } | undefined)?.code;

const issue = (
  problem: string,
  code?: NonNullable<PluginIssue["code"]>,
): PluginIssue => ({
  file: "/p/.agentbus/agents/x/agent.ts",
  field: null,
  problem,
  ...(code !== undefined && { code }),
});

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error("did not throw");
}

describe("codeOffIds", () => {
  it("includes an issue with code code_off, whatever its text", () => {
    expect(codeOffIds("audio", [issue("any text", "code_off")])).toEqual([
      "audio.x",
    ]);
  });

  it("excludes an issue with the trust text but no code", () => {
    expect(codeOffIds("audio", [issue(UNTRUSTED), issue(STALE)])).toEqual([]);
  });
});

describe.each([
  { name: "untrusted", hash: "", problem: UNTRUSTED },
  { name: "stale", hash: WRONG_HASH, problem: STALE },
])("inspect of a plugin whose code is $name", ({ hash, problem }) => {
  it("reports the trust problem on the agent's agent.ts", () => {
    const root = pluginRepo();
    expect(inspect(root, hash).errors).toEqual([
      expect.objectContaining({ file: agentTs(root), field: null, problem }),
    ]);
  });

  it("marks the trust error code_off", () => {
    expect(inspect(pluginRepo(), hash).errors.map(codeOf)).toEqual([
      "code_off",
    ]);
  });
});

describe("inspect of a plugin whose code is current", () => {
  it("reports no error", () => {
    const root = pluginRepo();
    expect(inspect(root, pluginCodeHash(root.definitionsDir)).errors).toEqual(
      [],
    );
  });
});

describe("inspect of a trusted plugin whose code cannot be read", () => {
  const unreadable = () => {
    const root = pluginRepo();
    const hash = pluginCodeHash(root.definitionsDir);
    mkdirSync(join(root.definitionsDir, "shared"), { recursive: true });
    symlinkSync("loop.ts", join(root.definitionsDir, "shared", "loop.ts"));
    const errors = inspect(root, hash).errors;
    return errors.find((e) => e.file === agentTs(root));
  };

  it("says the agent's code is not trusted", () => {
    expect(unreadable()?.problem).toMatch(/^its code is not trusted: /);
  });

  it("marks that error code_off", () => {
    expect(codeOf(unreadable())).toBe("code_off");
  });
});

describe("pluginView of an untrusted plugin", () => {
  const view = () => {
    const root = pluginRepo();
    const found = inspect(root, "");
    return {
      root,
      view: pluginView(anEntry({ path: root.repoDir }), found, "none", []),
    };
  };

  it("keeps the code mark out of its errors", () => {
    const out = view();
    expect(out.view.errors).toEqual([
      { file: agentTs(out.root), field: null, problem: UNTRUSTED },
    ]);
  });

  it("lists the code agent in codeOff", () => {
    expect(view().view.codeOff).toEqual(["audio.x"]);
  });

  it("keeps the code mark out of what validate gives too", () => {
    const root = pluginRepo();
    const out = validationOf(root.repoDir, inspect(root, ""), [], "none");
    expect(out.errors).toEqual([
      { file: agentTs(root), field: null, problem: UNTRUSTED },
    ]);
  });
});

describe("snapshotPluginCode", () => {
  it("refuses untrusted code with the trust text", () => {
    expect(messageOf(() => snapshotPluginCode(pluginRepo(), "audio"))).toBe(
      UNTRUSTED,
    );
  });

  it("refuses stale code with the stale text", () => {
    const root = { ...pluginRepo(), trustedHash: WRONG_HASH };
    expect(messageOf(() => snapshotPluginCode(root, "audio"))).toBe(STALE);
  });
});
