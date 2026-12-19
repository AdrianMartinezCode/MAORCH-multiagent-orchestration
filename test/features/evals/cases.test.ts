// Eval case files (ADR 0162 §4): `agents/<id>/evals/<suite>/<case>.md`.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { splitFrontmatter } from "../../../src/adapters/definitions/frontmatter.ts";
import { loadPlugins } from "../../../src/adapters/definitions/plugins.ts";
import { AgentConfigError } from "../../../src/core/domain/agent-config/errors.ts";
import type { PluginRoot } from "../../../src/core/domain/plugin-root.ts";
import {
  caseSourcesFor,
  fixturesDirFor,
  loadCases,
} from "../../../src/features/evals/adapters/cases.ts";
import {
  type EvalCase,
  parseCase,
  type Suite,
} from "../../../src/features/evals/domain/case.ts";

const FILE = "/p/agents/a/evals/regression/c.md";
const WHERE = { target: "a", suite: "regression" as Suite };

const parse = (data: unknown, body = "Do it.", where = WHERE): EvalCase =>
  parseCase(FILE, { data, body }, where);

const BASE = { suite: "regression" };

/** The error `fn` throws, which must be an `AgentConfigError` that is not the stub's. */
function failure(fn: () => unknown): AgentConfigError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(AgentConfigError);
    expect((err as Error).message).not.toMatch(/not implemented/);
    return err as AgentConfigError;
  }
  throw new Error("expected an AgentConfigError");
}

describe("parseCase", () => {
  it("parses a full case: every check kind, judge, source, input and reference", () => {
    const text = `---
suite: regression
trials: 2
workspace: fixture:small-ts
budget_usd: 1
checks:
  - { dim: success, state: completed }
  - { dim: checks-pass, run: "pnpm test" }
  - { dim: in-scope, files_within: ["src/slug.ts"] }
  - { dim: policy, no_denials: true }
  - { dim: questions, max_questions: 0 }
  - { dim: cost, max_cost_usd: 0.5 }
  - { dim: turns, max_turns: 10 }
  - { dim: found, result_matches: "off-by-one" }
judge: [covers-request]
source: t_1a2b3c4d
---

Add a slugify helper.

## Reference
What a passing answer contains.
`;
    expect(parseCase(FILE, splitFrontmatter(text, FILE), WHERE)).toEqual({
      target: "a",
      suite: "regression",
      name: "c",
      file: FILE,
      trials: 2,
      workspace: { kind: "fixture", name: "small-ts" },
      budgetUsd: 1,
      checks: [
        { dim: "success", kind: "state", state: "completed" },
        { dim: "checks-pass", kind: "run", command: "pnpm test" },
        { dim: "in-scope", kind: "files_within", globs: ["src/slug.ts"] },
        { dim: "policy", kind: "no_denials" },
        { dim: "questions", kind: "max_questions", max: 0 },
        { dim: "cost", kind: "max_cost_usd", max: 0.5 },
        { dim: "turns", kind: "max_turns", max: 10 },
        { dim: "found", kind: "result_matches", pattern: "off-by-one" },
      ],
      judge: ["covers-request"],
      source: "t_1a2b3c4d",
      input: "Add a slugify helper.",
      reference: "What a passing answer contains.",
    });
  });

  it("has no reference without a Reference section", () => {
    const c = parse(BASE, "Just the task.");
    expect(c.input).toBe("Just the task.");
    expect(c.reference).toBeUndefined();
  });

  it("defaults to 3 trials, no judge, no checks, no workspace, budget or source", () => {
    const c = parse(BASE);
    expect(c.trials).toBe(3);
    expect(c.judge).toEqual([]);
    expect(c.checks).toEqual([]);
    expect(c.workspace).toBeUndefined();
    expect(c.budgetUsd).toBeUndefined();
    expect(c.source).toBeUndefined();
  });

  it("reads a repo workspace from the top-level repo and ref keys", () => {
    const c = parse({ ...BASE, repo: "/src/x", ref: "abc1234" });
    expect(c.workspace).toEqual({
      kind: "repo",
      path: "/src/x",
      ref: "abc1234",
    });
    const full = "a".repeat(40);
    expect(parse({ ...BASE, repo: "/src/x", ref: full }).workspace).toEqual({
      kind: "repo",
      path: "/src/x",
      ref: full,
    });
  });

  it("takes the suite, target and name from where and the file", () => {
    const c = parseCase(
      "/p/teams/dev/evals/evals-holdout/hard-one.md",
      { data: { suite: "holdout" }, body: "x" },
      { target: "team:dev", suite: "holdout" },
    );
    expect([c.target, c.suite, c.name]).toEqual([
      "team:dev",
      "holdout",
      "hard-one",
    ]);
  });

  it.each([
    ["state", { state: "completed" }, { kind: "state", state: "completed" }],
    ["run", { run: "pnpm test" }, { kind: "run", command: "pnpm test" }],
    [
      "files_within",
      { files_within: ["a", "b"] },
      { kind: "files_within", globs: ["a", "b"] },
    ],
    ["no_denials", { no_denials: true }, { kind: "no_denials" }],
    ["max_questions", { max_questions: 2 }, { kind: "max_questions", max: 2 }],
    ["max_cost_usd", { max_cost_usd: 1.5 }, { kind: "max_cost_usd", max: 1.5 }],
    ["max_turns", { max_turns: 4 }, { kind: "max_turns", max: 4 }],
    [
      "result_matches",
      { result_matches: "^ok$" },
      { kind: "result_matches", pattern: "^ok$" },
    ],
  ])("parses a %s check", (_kind, check, expected) => {
    expect(parse({ ...BASE, checks: [{ dim: "d", ...check }] }).checks).toEqual(
      [{ dim: "d", ...expected }],
    );
  });

  it("accepts every task state in a state check", () => {
    for (const state of [
      "submitted",
      "working",
      "input-required",
      "completed",
      "failed",
      "canceled",
    ]) {
      expect(
        parse({ ...BASE, checks: [{ dim: "d", state }] }).checks[0],
      ).toMatchObject({ state });
    }
  });

  it.each([
    ["a missing suite", { suite: undefined }, "suite"],
    ["a suite that is not one of the three", { suite: "smoke" }, "suite"],
    ["a suite that differs from its folder", { suite: "capability" }, "suite"],
    ["trials of zero", { trials: 0 }, "trials"],
    ["fractional trials", { trials: 1.5 }, "trials"],
    ["trials as a string", { trials: "3" }, "trials"],
    ["a zero budget", { budget_usd: 0 }, "budget_usd"],
    ["a negative budget", { budget_usd: -1 }, "budget_usd"],
    ["a budget as a string", { budget_usd: "1" }, "budget_usd"],
    ["an unknown key", { owner: "x" }, "owner"],
    ["a workspace without fixture:", { workspace: "small-ts" }, "workspace"],
    [
      "a workspace with an empty fixture name",
      { workspace: "fixture:" },
      "workspace",
    ],
    [
      "a workspace with an upper-case name",
      { workspace: "fixture:Small" },
      "workspace",
    ],
    [
      "a workspace name starting with a digit",
      { workspace: "fixture:1a" },
      "workspace",
    ],
    ["a workspace that is not a string", { workspace: 3 }, "workspace"],
    ["a ref that is not hex", { repo: "/r", ref: "zzzzzzz" }, "ref"],
    ["a ref shorter than 7", { repo: "/r", ref: "abc12" }, "ref"],
    ["a ref longer than 40", { repo: "/r", ref: "a".repeat(41) }, "ref"],
    ["a judge that is not a list", { judge: "covers-request" }, "judge"],
    ["a judge with a non-string", { judge: [1] }, "judge"],
    ["checks that are not a list", { checks: { dim: "a" } }, "checks"],
  ])("rejects %s", (_what, patch, field) => {
    const err = failure(() => parse({ ...BASE, ...patch }));
    expect(err.file).toBe(FILE);
    expect(err.field).toBe(field);
  });

  it("rejects both a fixture workspace and a repo", () => {
    const err = failure(() =>
      parse({ ...BASE, workspace: "fixture:a", repo: "/r", ref: "abc1234" }),
    );
    expect(err.file).toBe(FILE);
    expect(["workspace", "repo"]).toContain(err.field);
  });

  it("rejects a repo without a ref, and a ref without a repo", () => {
    expect(["repo", "ref"]).toContain(
      failure(() => parse({ ...BASE, repo: "/r" })).field,
    );
    expect(["repo", "ref"]).toContain(
      failure(() => parse({ ...BASE, ref: "abc1234" })).field,
    );
  });

  it.each([
    ["no dim", [{ run: "x" }]],
    ["two kind keys", [{ dim: "my-dim", run: "x", no_denials: true }]],
    ["no kind key", [{ dim: "my-dim" }]],
    ["an unknown key", [{ dim: "my-dim", cheque: "x" }]],
    ["a state that is not a task state", [{ dim: "my-dim", state: "done" }]],
    ["an empty run command", [{ dim: "my-dim", run: "" }]],
    ["a run that is not a string", [{ dim: "my-dim", run: 3 }]],
    ["an empty files_within", [{ dim: "my-dim", files_within: [] }]],
    [
      "a files_within with a non-string",
      [{ dim: "my-dim", files_within: [1] }],
    ],
    ["no_denials false", [{ dim: "my-dim", no_denials: false }]],
    ["a negative max_questions", [{ dim: "my-dim", max_questions: -1 }]],
    ["a fractional max_questions", [{ dim: "my-dim", max_questions: 1.5 }]],
    ["a zero max_cost_usd", [{ dim: "my-dim", max_cost_usd: 0 }]],
    ["a zero max_turns", [{ dim: "my-dim", max_turns: 0 }]],
    ["a fractional max_turns", [{ dim: "my-dim", max_turns: 2.5 }]],
    [
      "a result_matches that is not a string",
      [{ dim: "my-dim", result_matches: 3 }],
    ],
    ["an invalid regex", [{ dim: "my-dim", result_matches: "(" }]],
    ["a check that is not a mapping", ["my-dim"]],
  ])("rejects a check with %s, naming the checks field", (_what, checks) => {
    const ok = { dim: "first", state: "completed" };
    const err = failure(() => parse({ ...BASE, checks: [ok, ...checks] }));
    expect(err.file).toBe(FILE);
    expect(err.field).toBe("checks");
  });

  it("names the dim of a bad check in the message", () => {
    const err = failure(() =>
      parse({ ...BASE, checks: [{ dim: "my-dim", no_denials: false }] }),
    );
    expect(err.message).toMatch(/my-dim|\b1\b/);
  });

  it("rejects a dimension used by two checks", () => {
    const err = failure(() =>
      parse({
        ...BASE,
        checks: [
          { dim: "same", state: "completed" },
          { dim: "same", no_denials: true },
        ],
      }),
    );
    expect(err.field).toBe("checks");
    expect(err.message).toContain("same");
  });

  it("rejects an empty body, or a body that is only a Reference", () => {
    for (const body of ["", "  \n", "## Reference\nOnly this."]) {
      const err = failure(() => parse(BASE, body));
      expect(err.file).toBe(FILE);
      expect(err.field).toBe("body");
    }
  });

  it("rejects frontmatter that is not a mapping", () => {
    const err = failure(() => parse(["x"]));
    expect(err.file).toBe(FILE);
    expect(err.field).toBeNull();
  });
});

describe("loadCases", () => {
  const tmp = () => mkdtempSync(join(tmpdir(), "cases-"));
  const put = (path: string, text: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const md = (suite: string, extra = "", body = "Do it.") =>
    `---\nsuite: ${suite}\n${extra}---\n${body}\n`;

  it("reads agent and team cases of every suite, sorted, and ignores other files", () => {
    const root = tmp();
    const def = (...p: string[]) => join(root, ...p);
    put(def("agents/c/evals/evals-holdout/h.md"), md("holdout"));
    put(def("agents/b/evals/capability/z.md"), md("capability"));
    put(def("agents/a/evals/regression/y.md"), md("regression"));
    put(def("agents/a/evals/regression/x.md"), md("regression", "trials: 5\n"));
    put(def("agents/a/evals/regression/notes.txt"), "not a case");
    put(def("teams/dev/evals/regression/t.md"), md("regression"));
    const { cases, errors } = loadCases([{ definitionsDir: root }], {
      fixturesDir: def("evals/fixtures"),
    });
    expect(errors).toEqual([]);
    expect(cases.map((c) => [c.target, c.suite, c.name])).toEqual([
      ["a", "regression", "x"],
      ["a", "regression", "y"],
      ["b", "capability", "z"],
      ["c", "holdout", "h"],
      ["team:dev", "regression", "t"],
    ]);
    expect(cases[0]?.file).toBe(def("agents/a/evals/regression/x.md"));
    expect(cases[0]?.trials).toBe(5);
  });

  it("qualifies the targets of a plugin's cases", () => {
    const root = tmp();
    put(join(root, "agents/mixer/evals/regression/m.md"), md("regression"));
    put(join(root, "teams/dev/evals/capability/d.md"), md("capability"));
    const { cases, errors } = loadCases(
      [{ definitionsDir: root, plugin: "audio" }],
      {
        fixturesDir: join(root, "evals/fixtures"),
      },
    );
    expect(errors).toEqual([]);
    expect(cases.map((c) => [c.target, c.suite, c.name])).toEqual([
      ["audio.mixer", "regression", "m"],
      ["team:audio.dev", "capability", "d"],
    ]);
  });

  it("reports a bad case with its file and field and still loads the others", () => {
    const root = tmp();
    const dir = join(root, "agents/a/evals/regression");
    put(join(dir, "good.md"), md("regression"));
    put(join(dir, "bad-key.md"), md("regression", "owner: x\n"));
    put(join(dir, "broken.md"), "no frontmatter here\n");
    put(join(dir, "wrong-suite.md"), md("capability"));
    const { cases, errors } = loadCases([{ definitionsDir: root }], {
      fixturesDir: join(root, "evals/fixtures"),
    });
    expect(cases.map((c) => c.name)).toEqual(["good"]);
    expect(errors.every((e) => e instanceof AgentConfigError)).toBe(true);
    const by = (name: string) =>
      errors.find((e) => e.file === join(dir, `${name}.md`));
    expect(errors).toHaveLength(3);
    expect(by("bad-key")?.field).toBe("owner");
    expect(by("wrong-suite")?.field).toBe("suite");
    expect(by("broken")).toBeDefined();
  });

  it("checks that the fixture of a workspace is a folder under fixturesDir", () => {
    const root = tmp();
    const dir = join(root, "agents/a/evals/regression");
    put(join(dir, "has.md"), md("regression", "workspace: fixture:small-ts\n"));
    put(join(dir, "lacks.md"), md("regression", "workspace: fixture:nope\n"));
    mkdirSync(join(root, "evals/fixtures/small-ts"), { recursive: true });
    const { cases, errors } = loadCases([{ definitionsDir: root }], {
      fixturesDir: join(root, "evals/fixtures"),
    });
    expect(cases.map((c) => c.name)).toEqual(["has"]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.file).toBe(join(dir, "lacks.md"));
    expect(errors[0]?.field).toBe("workspace");
    expect(errors[0]?.message).toContain("nope");
  });

  it("reports a folder under evals/ that is not a suite, naming the folder", () => {
    const root = tmp();
    put(join(root, "agents/a/evals/regresion/x.md"), md("regression"));
    put(join(root, "agents/a/evals/regression/ok.md"), md("regression"));
    const { cases, errors } = loadCases([{ definitionsDir: root }], {
      fixturesDir: join(root, "evals/fixtures"),
    });
    expect(cases.map((c) => c.name)).toEqual(["ok"]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(AgentConfigError);
    expect(`${errors[0]?.file} ${errors[0]?.message}`).toContain("regresion");
  });

  it("is empty for agents with no evals folder, and for missing agents or teams folders", () => {
    const root = tmp();
    mkdirSync(join(root, "agents/a"), { recursive: true });
    put(join(root, "agents/a/agent.md"), "---\nname: A\n---\nx\n");
    const none = tmp();
    const opts = { fixturesDir: join(root, "evals/fixtures") };
    expect(loadCases([{ definitionsDir: root }], opts)).toEqual({
      cases: [],
      errors: [],
    });
    expect(loadCases([{ definitionsDir: none }], opts)).toEqual({
      cases: [],
      errors: [],
    });
  });
});

describe("caseSourcesFor and fixturesDirFor", () => {
  const FIXTURE = join(
    import.meta.dirname,
    "..",
    "..",
    "fixtures",
    "plugins",
    "audio",
  );
  const ROOT: PluginRoot = {
    definitionsDir: join(FIXTURE, ".agentbus"),
    repoDir: FIXTURE,
    serverRoot: join(import.meta.dirname, "..", "..", ".."),
  };
  const project = mkdtempSync(join(tmpdir(), "case-sources-"));
  const agentsDir = join(project, "agents");

  it("lists core first, then one source per loaded plugin", () => {
    const loaded = loadPlugins([ROOT]).plugins;
    expect(loaded.map((p) => p.manifest.id)).toEqual(["audio"]);
    const sources = caseSourcesFor(agentsDir, [ROOT]);
    expect(sources).toHaveLength(2);
    expect(sources[0]?.definitionsDir).toBe(project);
    expect(sources[0]?.plugin).toBeUndefined();
    expect(sources[1]).toEqual({
      definitionsDir: ROOT.definitionsDir,
      plugin: "audio",
    });
  });

  it("is only core when there are no plugin roots", () => {
    expect(caseSourcesFor(agentsDir, [])).toEqual([
      { definitionsDir: project },
    ]);
  });

  it("finds the fixtures in evals/fixtures of the project", () => {
    expect(fixturesDirFor(agentsDir)).toBe(join(project, "evals", "fixtures"));
  });
});
