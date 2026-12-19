// One eval case, `agents/<id>/evals/<suite>/<case>.md` (ADR 0162 §4). Parsing
// follows ADR 0011: hand-written checks, every problem an AgentConfigError
// naming the file and the field. The folders are read in adapters/cases.ts.
import { AgentConfigError } from "../../../core/domain/agent-config/errors.ts";
import { TASK_STATES } from "../../../core/domain/task.ts";

/** `holdout` is the folder `evals-holdout`; the runner reads it, no agent does. */
export type Suite = "regression" | "capability" | "holdout";

/** The folder name of each suite. */
export const SUITE_FOLDERS: Record<Suite, string> = {
  regression: "regression",
  capability: "capability",
  holdout: "evals-holdout",
};

export type CaseWorkspace =
  | { kind: "fixture"; name: string }
  | { kind: "repo"; path: string; ref: string };

/** A code grader: one dimension, one check (ADR 0162 §4, E2). */
export type Check = { dim: string } & (
  | { kind: "state"; state: string }
  | { kind: "run"; command: string }
  | { kind: "files_within"; globs: string[] }
  | { kind: "no_denials" }
  | { kind: "max_questions"; max: number }
  | { kind: "max_cost_usd"; max: number }
  | { kind: "max_turns"; max: number }
  | { kind: "result_matches"; pattern: string }
);

export type EvalCase = {
  /** An agent id, or `team:<id>`; plugin ones are qualified. */
  target: string;
  suite: Suite;
  /** The file name without `.md`. */
  name: string;
  file: string;
  trials: number;
  workspace?: CaseWorkspace;
  budgetUsd?: number;
  checks: Check[];
  /** Rubrics that judge each trial (graded in a later part). */
  judge: string[];
  /** The real task the case came from. */
  source?: string;
  /** The task input: the body before `## Reference`. */
  input: string;
  /** What a passing answer contains: the body after `## Reference`. */
  reference?: string;
};

const SUITES = Object.keys(SUITE_FOLDERS) as Suite[];
const KEYS = [
  "suite",
  "trials",
  "workspace",
  "repo",
  "ref",
  "budget_usd",
  "checks",
  "judge",
  "source",
];
const CHECK_KINDS = [
  "state",
  "run",
  "files_within",
  "no_denials",
  "max_questions",
  "max_cost_usd",
  "max_turns",
  "result_matches",
];
const DIM = /^[a-z][a-z0-9-]*$/;
const FIXTURE = /^fixture:([a-z][a-z0-9-]*)$/;
const REF = /^[0-9a-f]{7,40}$/;
const REFERENCE_HEADING = /^##[ \t]+Reference[ \t]*$/m;

const DEFAULT_TRIALS = 3;

const isText = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";
const isNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/**
 * The case in `file`, given its frontmatter and body and where its folder
 * puts it; throws an `AgentConfigError`. The body before a `## Reference`
 * heading is the task input and the rest is the reference. A regex in
 * `result_matches` is matched case-insensitively (the runner does that).
 */
export function parseCase(
  file: string,
  { data, body }: { data: unknown; body: string },
  where: { target: string; suite: Suite },
): EvalCase {
  const fail = (field: string | null, problem: string): never => {
    throw new AgentConfigError(file, field, problem);
  };
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    fail(null, "frontmatter must be a YAML mapping");
  }
  const raw = data as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!KEYS.includes(key)) {
      fail(key, `unknown key (expected ${KEYS.join(", ")})`);
    }
  }

  if (!(SUITES as unknown[]).includes(raw.suite)) {
    fail("suite", `must be one of: ${SUITES.join(", ")}`);
  }
  if (raw.suite !== where.suite) {
    fail(
      "suite",
      `is "${String(raw.suite)}" but the file is in the ${SUITE_FOLDERS[where.suite]}/ folder, so it must be "${where.suite}"`,
    );
  }

  const trials = raw.trials ?? DEFAULT_TRIALS;
  if (!Number.isInteger(trials) || (trials as number) < 1) {
    fail("trials", "must be a whole number of at least 1");
  }
  if (raw.budget_usd !== undefined) {
    if (!isNumber(raw.budget_usd) || raw.budget_usd <= 0) {
      fail("budget_usd", "must be a number above 0");
    }
  }
  if (raw.source !== undefined && !isText(raw.source)) {
    fail("source", "must be a task id");
  }
  const judge = raw.judge ?? [];
  if (!Array.isArray(judge) || !judge.every(isText)) {
    fail("judge", "must be a list of rubric names");
  }

  const heading = REFERENCE_HEADING.exec(body);
  const input = heading ? body.slice(0, heading.index) : body;
  const reference = heading
    ? body.slice(heading.index + heading[0].length).trim()
    : "";
  if (input.trim() === "") {
    fail("body", "needs the task input before any ## Reference section");
  }

  return {
    target: where.target,
    suite: where.suite,
    name: (file.split("/").pop() ?? "").replace(/\.md$/, ""),
    file,
    trials: trials as number,
    ...workspaceOf(raw, fail),
    ...(raw.budget_usd !== undefined && {
      budgetUsd: raw.budget_usd as number,
    }),
    checks: checksOf(raw.checks ?? [], fail),
    judge: (judge as string[]).map((r) => r.trim()),
    ...(raw.source !== undefined && { source: (raw.source as string).trim() }),
    input: input.trim(),
    ...(reference !== "" && { reference }),
  };
}

type Fail = (field: string | null, problem: string) => never;

/** `workspace: fixture:<name>`, or `repo` with `ref`; none is fine. */
function workspaceOf(
  raw: Record<string, unknown>,
  fail: Fail,
): { workspace?: CaseWorkspace } {
  const { workspace, repo, ref } = raw;
  let fixture: string | undefined;
  if (workspace !== undefined) {
    const m = typeof workspace === "string" ? FIXTURE.exec(workspace) : null;
    if (!m) {
      fail(
        "workspace",
        "must be fixture:<name> (lowercase letters, digits or -); a repo goes in repo: and ref:",
      );
    }
    fixture = m?.[1];
  }
  if (repo !== undefined && !isText(repo)) fail("repo", "must be a path");
  if (ref !== undefined && (typeof ref !== "string" || !REF.test(ref))) {
    fail("ref", "must be a commit sha of 7 to 40 hex characters");
  }
  if (fixture !== undefined) {
    if (repo !== undefined || ref !== undefined) {
      fail("workspace", "is a fixture, so repo and ref cannot be given too");
    }
    return { workspace: { kind: "fixture", name: fixture } };
  }
  if (repo === undefined && ref === undefined) return {};
  if (repo === undefined) fail("repo", "is required with ref");
  if (ref === undefined) fail("ref", "is required with repo");
  return {
    workspace: {
      kind: "repo",
      path: (repo as string).trim(),
      ref: ref as string,
    },
  };
}

function checksOf(written: unknown, fail: Fail): Check[] {
  if (!Array.isArray(written)) fail("checks", "must be a list of checks");
  const checks = (written as unknown[]).map((entry, i) =>
    checkOf(entry, i, fail),
  );
  const dup = checks.find(
    (c, i) => checks.findIndex((o) => o.dim === c.dim) !== i,
  );
  if (dup) fail("checks", `dimension "${dup.dim}" is used by two checks`);
  return checks;
}

/** One entry of `checks:`: a `dim` and exactly one kind key. */
function checkOf(entry: unknown, index: number, fail: Fail): Check {
  const at = `check #${index + 1}`;
  const bad = (problem: string): never => fail("checks", `${at}: ${problem}`);
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
    return bad("must be a mapping with dim and one check");
  }
  const raw = entry as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (key !== "dim" && !CHECK_KINDS.includes(key)) {
      bad(
        `unknown key "${key}" (expected dim and one of ${CHECK_KINDS.join(", ")})`,
      );
    }
  }
  if (!isText(raw.dim) || !DIM.test(raw.dim.trim())) {
    bad("dim must be lowercase letters, digits or -");
  }
  const dim = (raw.dim as string).trim();
  const label = `check "${dim}"`;
  const kinds = CHECK_KINDS.filter((k) => raw[k] !== undefined);
  if (kinds.length !== 1) {
    return bad(`${label} needs exactly one of ${CHECK_KINDS.join(", ")}`);
  }
  const kind = kinds[0] as string;
  const v = raw[kind];
  const whole = (min: number) => Number.isInteger(v) && (v as number) >= min;
  switch (kind) {
    case "state":
      if (!(TASK_STATES as readonly unknown[]).includes(v)) {
        bad(`${label}: state must be one of ${TASK_STATES.join(", ")}`);
      }
      return { dim, kind, state: v as string };
    case "run":
      if (!isText(v)) bad(`${label}: run must be a command`);
      return { dim, kind, command: (v as string).trim() };
    case "files_within":
      if (!Array.isArray(v) || v.length === 0 || !v.every(isText)) {
        bad(
          `${label}: files_within must be a non-empty list of paths or globs`,
        );
      }
      return { dim, kind, globs: (v as string[]).map((g) => g.trim()) };
    case "no_denials":
      if (v !== true) bad(`${label}: no_denials can only be true`);
      return { dim, kind };
    case "max_questions":
      if (!whole(0))
        bad(`${label}: max_questions must be a whole number, 0 or more`);
      return { dim, kind, max: v as number };
    case "max_cost_usd":
      if (!isNumber(v) || v <= 0)
        bad(`${label}: max_cost_usd must be a number above 0`);
      return { dim, kind, max: v as number };
    case "max_turns":
      if (!whole(1))
        bad(`${label}: max_turns must be a whole number, 1 or more`);
      return { dim, kind, max: v as number };
    default: {
      // result_matches
      if (!isText(v))
        bad(`${label}: result_matches must be a regular expression`);
      try {
        new RegExp(v as string, "i");
      } catch (err) {
        bad(
          `${label}: result_matches is not a valid regex: ${(err as Error).message}`,
        );
      }
      return { dim, kind: "result_matches", pattern: v as string };
    }
  }
}
