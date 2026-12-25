// The evals service over the real stack (ADR 0162 §6, §9): case files of core and
// of each plugin, with the plugin's id on its agents, and the service a server
// builds from its task service deps.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { fsDefinitions } from "../../../src/adapters/definitions/definitions.ts";
import { SqliteStore } from "../../../src/adapters/sqlite/sqlite-store.ts";
import { systemIds } from "../../../src/adapters/system/ids.ts";
import type { PluginRoot } from "../../../src/core/domain/plugin-root.ts";
import { loadCases } from "../../../src/features/evals/adapters/cases.ts";
import { startJudging } from "../../../src/features/evals/adapters/judging.ts";
import {
  caseSources,
  evalsService,
  judgeParallel,
  loadAllCases,
  setServerParallel,
} from "../../../src/features/evals/adapters/service.ts";
import type { Definitions } from "../../../src/ports/definitions.ts";
import { systemClock } from "../../clock.ts";
import { hostPorts } from "../../ports.ts";
import { prolog } from "../../prolog.ts";

const repo = resolve(".");
const FIXTURE = join(repo, "test", "fixtures", "plugins", "audio");
const tmp = mkdtempSync(join(tmpdir(), "evals-wiring-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function put(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

const CASE =
  "---\nsuite: regression\ntrials: 1\nworkspace: fixture:small-ts\nchecks:\n  - { dim: success, state: completed }\n---\nDo it.\n";

/** The audio fixture plugin with one case for its `mixer` agent. */
function pluginRoot(): PluginRoot {
  const repoDir = join(tmp, "audio");
  cpSync(FIXTURE, repoDir, { recursive: true });
  put(
    join(
      repoDir,
      ".agentbus",
      "agents",
      "mixer",
      "evals",
      "regression",
      "fade.md",
    ),
    CASE,
  );
  return {
    definitionsDir: join(repoDir, ".agentbus"),
    repoDir,
    serverRoot: repo,
  };
}

const agentsDir = resolve("agents");

describe("case sources", () => {
  const definitions = fsDefinitions(agentsDir, [pluginRoot()]);

  it("name core's folders, then each loaded plugin with its id", () => {
    const sources = caseSources(definitions);
    expect(sources[0]).toEqual({ definitionsDir: repo });
    expect(sources.slice(1).map((s) => s.plugin)).toEqual(["audio"]);
  });

  it("find the plugin agent's case as <plugin>.<name>, and core's as they are", () => {
    const { cases, errors } = loadCases(caseSources(definitions));
    expect(errors).toEqual([]);
    const targets = new Set(cases.map((c) => c.target));
    expect(targets.has("audio.mixer")).toBe(true);
    expect(targets.has("builder")).toBe(true);
  });
});

describe("loadAllCases", () => {
  it("adds the held-out cases of <serverRoot>/data/evals-holdout/ to the repo's", () => {
    const root = join(tmp, "holdout-root");
    put(join(root, "agents", "scout", "evals", "regression", "r.md"), CASE);
    put(join(root, "data", "evals-holdout", "scout", "h.md"), CASE);
    const definitions = {
      root: { serverRoot: root, definitionsDir: root },
      plugins: () => ({ plugins: [] }),
    } as unknown as Definitions;
    const { cases, errors } = loadAllCases(definitions);
    expect(errors).toEqual([]);
    expect(cases.map((c) => [c.target, c.id, c.heldout])).toEqual([
      ["scout", "r", false],
      ["scout", "h", true],
    ]);
  });
});

// ADR 0168 §7: the judge sample runs as many judge tasks at once as the server runs turns.
describe("judgeParallel", () => {
  afterEach(() => setServerParallel(undefined));

  it("is the deps' limit, else the one the server announced, else 4", () => {
    expect(judgeParallel({})).toBe(4);
    setServerParallel(7);
    expect(judgeParallel({})).toBe(7);
    expect(judgeParallel({ parallel: 2 })).toBe(2);
  });

  it("ignores a limit that is not a whole number from 1 up", () => {
    setServerParallel(Number.POSITIVE_INFINITY);
    expect(judgeParallel({})).toBe(4);
    setServerParallel(0);
    expect(judgeParallel({})).toBe(4);
  });
});

// ADR 0185: the weekly judging a server starts, over its real task service and gate.
describe("startJudging", () => {
  it("makes one judge task through the gate and writes its verdict", async () => {
    const store = new SqliteStore(join(tmp, "judging.db"));
    const { id } = store.tasks.create({
      agent: "builder",
      requestedBy: "human",
      input: "do it",
    });
    store.tasks.setState(id, "working");
    store.tasks.setState(id, "completed", { result: "done" });
    store.evals.setLabellingSettings({ enabled: true });
    const stop = startJudging({
      // A week from now, so the task above is of the last full week.
      clock: {
        ...systemClock,
        now: () => Date.now() + 7 * 86_400_000,
        every: () => () => {},
      },
      ids: systemIds,
      store,
      definitions: fsDefinitions(agentsDir, []),
      workspace: hostPorts.workspace,
      ...prolog(agentsDir),
    });
    const judgeTasks = () =>
      store.tasks.list().filter((t) => t.requestedBy === "evals:judge-weekly");
    try {
      await expect.poll(() => judgeTasks().length).toBe(1);
      const [made] = judgeTasks();
      if (!made) throw new Error("no judge task");
      expect(made.agent).toBe("eval-judge");
      // What a second caller of the same item waits on.
      expect(store.evals.openTask("eval-judge", made.input)).toBe(made.id);
      store.tasks.setState(made.id, "working");
      store.tasks.setState(made.id, "completed", {
        result: '{"reasoning":"fine","verdict":"pass"}',
      });
      await expect
        .poll(() => store.evals.realJudgeRows().map((r) => r.verdict), {
          timeout: 10_000,
        })
        .toEqual(["pass"]);
    } finally {
      stop();
      store.close();
    }
  });
});

describe("evalsService", () => {
  it("is built from a server's task service deps and reads its store", () => {
    const store = new SqliteStore(join(tmp, "agents.db"));
    try {
      const service = evalsService({
        clock: systemClock,
        ids: systemIds,
        store,
        definitions: fsDefinitions(agentsDir, [pluginRoot()]),
        workspace: hostPorts.workspace,
        ...prolog(agentsDir),
      });
      expect(service.listRuns()).toEqual([]);
      expect(service.getRun("e_nope")).toBeNull();
      expect(service.startRun("nobody", { createdBy: "human" })).toEqual({
        error: "no regression cases for nobody",
      });
    } finally {
      store.close();
    }
  });
});
