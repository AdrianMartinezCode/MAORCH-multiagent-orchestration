// What a plugin's markdown folder says of its loop (`kind: verification-loop`,
// ADR 0119): one maker, one or more verifiers, and when the loop stops.

import { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import type { FolderLoop } from "./plugin-folder.ts";
import type { FolderFile } from "./plugin-folder-file.ts";

/** The keys a loop adds to `WORKFLOW.md` and to its other files. */
export const LOOP_KEYS = {
  root: ["max_iterations", "on_exhausted", "budget_usd", "protected_paths"],
  file: ["role", "check", "criteria"],
};

const DEFAULT_ITERATIONS = 3;
const MAX_ITERATIONS = 5;
const ON_EXHAUSTED = ["escalate", "fail", "accept-with-findings"] as const;
const ROLES = ["maker", "verifier"];
const CHECKS = ["model", "executable"];

/** The settings of `WORKFLOW.md`, with the defaults filled in. */
export function loopOf(
  raw: Readonly<Record<string, unknown>>,
  file: string,
): FolderLoop {
  const fail = (field: string, problem: string): never => {
    throw new AgentConfigError(file, field, problem);
  };
  const turns = raw.max_iterations ?? DEFAULT_ITERATIONS;
  if (!Number.isInteger(turns) || (turns as number) < 1) {
    fail("max_iterations", "must be a whole number from 1");
  }
  if ((turns as number) > MAX_ITERATIONS) {
    fail("max_iterations", `must be at most ${MAX_ITERATIONS}`);
  }
  const out = raw.on_exhausted ?? "escalate";
  const onExhausted = ON_EXHAUSTED.find((way) => way === out);
  if (!onExhausted) {
    return fail("on_exhausted", `must be one of ${ON_EXHAUSTED.join(", ")}`);
  }
  const budget = raw.budget_usd;
  if (
    budget !== undefined &&
    (typeof budget !== "number" || !Number.isFinite(budget) || budget <= 0)
  ) {
    fail("budget_usd", "must be a positive number of dollars");
  }
  const paths = raw.protected_paths ?? [];
  if (
    !Array.isArray(paths) ||
    paths.some((p) => typeof p !== "string" || p.trim() === "")
  ) {
    fail("protected_paths", "must be a list of paths or globs");
  }
  return {
    maxIterations: turns as number,
    onExhausted,
    ...(budget !== undefined && { budgetUsd: budget as number }),
    protectedPaths: paths as string[],
  };
}

function checkFile(f: FolderFile, files: readonly FolderFile[]) {
  const fail = (field: string, problem: string): never => {
    throw new AgentConfigError(f.file, field, problem);
  };
  const { role, check, criteria } = f.loop;
  if (role !== undefined) {
    if (!ROLES.includes(role as string)) {
      fail("role", `must be one of ${ROLES.join(", ")}`);
    }
    if (f.path.includes("/")) {
      fail("role", "only a file at the workflow's root has a role");
    }
    if (f.agent === undefined) {
      fail("agent", `a ${role} names the agent that does it`);
    }
  }
  if (check !== undefined) {
    if (role !== "verifier") fail("check", "only a verifier has one");
    if (!CHECKS.includes(check as string)) {
      fail("check", `must be one of ${CHECKS.join(", ")}`);
    }
  }
  if (criteria !== undefined) {
    if (role === undefined) {
      fail("criteria", "only a maker or verifier has criteria");
    }
    const target = files.find((g) => g.path === criteria);
    if (!target) {
      return fail("criteria", "must be the path of a file of this workflow");
    }
    if (target.loop.role !== undefined) {
      fail("criteria", `"${criteria}" is a step, not criteria`);
    }
  }
}

/** One maker, and verifiers that are other agents; `root` is the `WORKFLOW.md`. */
export function checkLoopFiles(
  files: readonly FolderFile[],
  root: string,
): void {
  for (const f of files) checkFile(f, files);
  const makers = files.filter((f) => f.loop.role === "maker");
  const verifiers = files.filter((f) => f.loop.role === "verifier");
  const [maker] = makers;
  if (!maker || makers.length > 1) {
    throw new AgentConfigError(
      root,
      "role",
      `a verification loop has exactly one file with role: maker (found ${makers.length})`,
    );
  }
  if (verifiers.length === 0) {
    throw new AgentConfigError(
      root,
      "role",
      "a verification loop has at least one file with role: verifier",
    );
  }
  const same = verifiers.find((v) => v.agent === maker.agent);
  if (same) {
    throw new AgentConfigError(
      same.file,
      "agent",
      `a verifier is not the maker's agent (${maker.agent}): it checks with a fresh context`,
    );
  }
}
