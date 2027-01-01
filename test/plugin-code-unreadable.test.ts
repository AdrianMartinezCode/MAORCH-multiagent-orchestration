// Code the trust hash cannot read (a broken link, a loop, no permission) is that
// plugin's error, never a crash (ADR 0154); an events.json may not be a symlink.
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { loadAllAgents } from "../src/adapters/out/definitions/agents.ts";
import { trustOf } from "../src/adapters/out/definitions/plugin-checks.ts";
import { pluginCodeHash } from "../src/adapters/out/definitions/plugin-code.ts";
import {
  addPluginSources,
  loadSources,
} from "../src/adapters/out/definitions/sources.ts";
import type { PluginRoot } from "../src/core/plugin/domain/model/plugin-root.ts";
import { FsPluginSourceReader } from "../src/features/plugins/adapters/out/fs/fs-plugin-source.reader.ts";
import { UnreadablePluginCodeError } from "../src/features/plugins/domain/errors/unreadable-plugin-code.error.ts";

const repo = join(import.meta.dirname, "..");
const FIXTURE = join(import.meta.dirname, "fixtures", "plugins", "audio");
const isRoot = process.getuid?.() === 0;

const tmp = mkdtempSync(join(tmpdir(), "plugin-unreadable-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** Paths a test made unreadable, restored after it so the folder can be removed. */
const locked: string[] = [];
afterEach(() => {
  for (const path of locked.splice(0)) chmodSync(path, 0o755);
});

let n = 0;
function put(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const agentMd = (extra = "", runner = "claude-sdk") =>
  `---\nname: X\ndescription: d\nrunner: ${runner}\n${runner === "code" ? "" : "model: sonnet\n"}can_message: []\n${extra}---\nBody.\n`;

const tick = JSON.stringify({
  schedules: { tick: { body: "go", every: "1h" } },
});
const env = {};

function coreProject(): string {
  const agentsDir = join(tmp, `core-${n++}`, "agents");
  put(
    join(agentsDir, "base", "agent.md"),
    "---\nname: Base\ndescription: A tiny core agent.\nrunner: claude-sdk\nmodel: sonnet\nworkspace: .\ncan_message: []\n---\nYou are base.\n",
  );
  return agentsDir;
}

/** A copy of the audio fixture with a code agent, as plugin `id`, trusted as it is. */
function trusted(
  files: Record<string, string> = {},
  id = "audio",
): PluginRoot & { trustedHash: string } {
  const repoDir = join(tmp, `${id}-${n++}`);
  cpSync(FIXTURE, repoDir, { recursive: true });
  const defs = join(repoDir, ".agentbus");
  if (id !== "audio") {
    put(
      join(defs, "plugin.md"),
      `---\nid: ${id}\nname: ${id}\nversion: 0.1.0\ndescription: d\n---\n`,
    );
    put(join(defs, "agents", "mixer", "agent.md"), agentMd("workspace: .\n"));
  }
  const all = {
    "agents/coder/agent.md": agentMd("", "code"),
    "agents/coder/agent.ts": "export default { tools: [] };\n",
    "shared/help.ts": "export const help = 1;\n",
    ...files,
  };
  for (const [path, text] of Object.entries(all)) put(join(defs, path), text);
  return {
    definitionsDir: defs,
    repoDir,
    serverRoot: repo,
    trustedHash: pluginCodeHash(defs),
  };
}

const source = new FsPluginSourceReader({ home: tmp });
const inspected = (root: PluginRoot & { trustedHash: string }) =>
  source.inspect(root.repoDir, repo, root.trustedHash).errors;

/** The ids of the agents that load without an error. */
const working = (agentsDir: string, roots: PluginRoot[]): string[] =>
  loadAllAgents(agentsDir, roots).flatMap((a) => {
    try {
      a.load();
      return [a.id];
    } catch {
      return [];
    }
  });

function errorOf(agentsDir: string, roots: PluginRoot[], id: string): string {
  const agent = loadAllAgents(agentsDir, roots).find((a) => a.id === id);
  if (!agent) throw new Error(`no agent ${id}`);
  try {
    agent.load();
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error(`${id} loaded`);
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  throw new Error("did not throw");
}

type Breakage = {
  name: string;
  file: string;
  folder?: true;
  needsPermissions?: true;
  make: (defs: string) => void;
};

const BREAKAGES: Breakage[] = (
  [
    {
      name: "a dangling symlink",
      file: ".#agent.ts",
      make: (defs) =>
        symlinkSync(
          "nobody@host.123",
          join(defs, "agents", "coder", ".#agent.ts"),
        ),
    },
    {
      name: "a symlink to a folder",
      file: "x.ts",
      make: (defs) => symlinkSync("skills", join(defs, "shared", "x.ts")),
    },
    {
      name: "a link loop",
      file: "loop.ts",
      make: (defs) => symlinkSync("loop.ts", join(defs, "shared", "loop.ts")),
    },
    {
      name: "an unreadable file",
      file: "secret.ts",
      needsPermissions: true,
      make: (defs) => {
        const path = join(defs, "shared", "secret.ts");
        put(path, "export const s = 1;\n");
        chmodSync(path, 0o000);
        locked.push(path);
      },
    },
    {
      name: "an unreadable folder",
      file: "locked",
      folder: true,
      needsPermissions: true,
      make: (defs) => {
        const path = join(defs, "shared", "locked");
        mkdirSync(path);
        chmodSync(path, 0o000);
        locked.push(path);
      },
    },
  ] satisfies Breakage[] as Breakage[]
).filter((b) => !(isRoot && b.needsPermissions));

/** A trusted plugin, then broken. */
function broken(b: Breakage, files: Record<string, string> = {}) {
  const root = trusted(files);
  b.make(root.definitionsDir);
  return root;
}

describe.each(BREAKAGES)("trusted plugin code with $name", (b) => {
  it("is stale, not a throw", () => {
    expect(trustOf(broken(b))).toBe("stale");
  });

  it("is stale for the disk plugin source", () => {
    const root = broken(b);
    expect(source.trustOf(root.repoDir, root.trustedHash)).toBe("stale");
  });

  it("is inspected, with an error naming the file", () => {
    const errors = inspected(broken(b));
    expect(errors.map((e) => `${e.file}: ${e.problem}`).join("\n")).toContain(
      b.file,
    );
  });

  // A folder that cannot be listed could hide a .pl file: the whole plugin is dropped.
  it.runIf(b.folder)("loads none of the plugin's agents", () => {
    const ids = working(coreProject(), [broken(b)]);
    expect(ids).toEqual(["base"]);
  });

  it.skipIf(b.folder)(
    "gives the code agent a not-trusted load error naming the file",
    () => {
      const message = errorOf(coreProject(), [broken(b)], "audio.coder");
      expect(message).toContain("its code is not trusted: ");
      expect(message).toContain(b.file);
    },
  );

  it.skipIf(b.folder)("still loads the plugin's markdown agents", () => {
    const agentsDir = coreProject();
    const ids = working(agentsDir, [broken(b)]);
    expect(ids).toContain("audio.reviewer");
    expect(ids).not.toContain("audio.coder");
  });

  it("cannot be pinned, with a UnreadablePluginCodeError naming the file", () => {
    const root = broken(b);
    const err = thrownBy(() => source.pinned(root.repoDir));
    expect(err).toBeInstanceOf(UnreadablePluginCodeError);
    expect((err as Error).message).toContain(b.file);
  });

  it("leaves the other plugin's events and reports the file", () => {
    const events = { "agents/mixer/events.json": tick };
    const bad = broken(b, events);
    const healthy = trusted(events, "video");
    const sources = addPluginSources(
      loadSources(join(tmp, "no-events.json"), env),
      [bad, healthy],
      env,
    );
    expect(sources.schedules.map((s) => s.name)).toEqual(["video.mixer.tick"]);
    // The dropped plugin of an unreadable folder is reported where plugins load.
    if (!b.folder) expect(sources.errors.join("\n")).toContain(b.file);
  });
});

const LINKS = [
  { name: "a hashed .ts file", target: "../../shared/help.ts" },
  { name: "a .json file in shared", target: "../../shared/ev.json" },
  { name: "nothing", target: "../../shared/gone.json" },
];

describe.each(LINKS)("an events.json that is a symlink to $name", (link) => {
  /** Trusted with a plain events.json on the reviewer, then the mixer's is linked. */
  const linked = () => {
    const root = trusted({
      "shared/ev.json": tick,
      "agents/reviewer/events.json": tick,
    });
    symlinkSync(
      link.target,
      join(root.definitionsDir, "agents", "mixer", "events.json"),
    );
    return root;
  };

  it("makes the trust stale", () => {
    expect(trustOf(linked())).toBe("stale");
  });

  it("is an inspection error", () => {
    expect(inspected(linked())).toContainEqual(
      expect.objectContaining({
        file: expect.stringContaining("events.json"),
        problem: expect.stringMatching(/symlink/),
      }),
    );
  });

  it("cannot be pinned", () => {
    const root = linked();
    const err = thrownBy(() => source.pinned(root.repoDir));
    expect(err).toBeInstanceOf(UnreadablePluginCodeError);
    expect((err as Error).message).toMatch(/symlink/);
  });

  it("registers none of the plugin's sources", () => {
    const sources = addPluginSources(
      loadSources(join(tmp, "no-events.json"), env),
      [linked()],
      env,
    );
    expect(sources.schedules).toEqual([]);
    expect(sources.webhooks.size).toBe(0);
  });
});

describe("a plain events.json", () => {
  it("keeps working", () => {
    const root = trusted({ "agents/mixer/events.json": tick });
    expect(trustOf(root)).toBe("current");
    expect(inspected(root)).toEqual([]);
    expect(source.pinned(root.repoDir).files).toContain(
      "agents/mixer/events.json",
    );
    const sources = addPluginSources(
      loadSources(join(tmp, "no-events.json"), env),
      [root],
      env,
    );
    expect(sources.schedules.map((s) => s.name)).toEqual(["audio.mixer.tick"]);
  });
});
