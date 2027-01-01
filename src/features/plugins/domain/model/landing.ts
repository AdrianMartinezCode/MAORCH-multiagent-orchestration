// The rules of `land_plugin` (ADR 0160): what is checked, in which order, and
// which changed path may not land and why. Pure: git is the gateway's.

import { PLUGIN_DIR } from "../../../../core/plugin/domain/model/plugin-root.ts";

const SYMLINK = "120000";
const GITLINK = "160000";

/** Where, which branch, and which commit the grant covers. */
export type LandArgs = { branch: string; checkout: string; sha: string };

export type Landed = {
  landed: string;
  branch: string;
  from: string;
  files: string[];
};

/** One changed path of the commit, with both file modes. */
export type LandingChange = {
  oldMode: string;
  newMode: string;
  path: string;
  /** Whether it is code the trust hash covers, by its name or by what is pinned now. */
  covered: boolean;
};

/** The checks of a landing, in the order they run. */
export const LANDING_CHECKS = [
  "source",
  "branch",
  "clean",
  "fast_forward",
  "paths",
] as const;

export type LandingCheck = (typeof LANDING_CHECKS)[number];

/** What one check looks at, read at the moment of the check. */
export type LandingFact =
  | { check: "source"; head: string | undefined }
  | { check: "branch"; current: string }
  | { check: "clean"; status: string }
  | { check: "fast_forward"; fastForward: boolean }
  | { check: "paths"; changes: LandingChange[] };

export const NO_WORKSPACE =
  "land_plugin needs this task's workspace, and this task has none";

export const missingBranch = (source: string, checkout: string): string =>
  `land_plugin: the caller's task branch '${source}' is missing in ${checkout}`;

/** Why a changed path may not land, or undefined when it may. */
export function pathProblem(change: LandingChange): string | undefined {
  const { path } = change;
  if (!path.startsWith(`${PLUGIN_DIR}/`)) {
    return `'${path}' is outside ${PLUGIN_DIR}/`;
  }
  if (change.oldMode === SYMLINK || change.newMode === SYMLINK) {
    return `'${path}' is a symlink`;
  }
  if (change.oldMode === GITLINK || change.newMode === GITLINK) {
    return `'${path}' is a gitlink (a submodule)`;
  }
  if (/\.pl$/i.test(path) || change.covered) {
    return `'${path}' is code or rules the plugin's trust hash covers, so only a person adds it`;
  }
  return undefined;
}

/** Why the landing of `request` from the task branch `source` is refused by this fact, or null. */
export function landingRefusal(
  request: LandArgs & { source: string },
  fact: LandingFact,
): string | null {
  const { branch, sha, source } = request;
  switch (fact.check) {
    case "source":
      return fact.head === sha
        ? null
        : `land_plugin: the task branch '${source}' moved since the approval, so ${sha} is not what it holds now; ask again`;
    case "branch":
      return fact.current === branch
        ? null
        : `land_plugin: the checkout is on '${fact.current}', not '${branch}'; it lands only on the branch you named`;
    case "clean":
      return fact.status === ""
        ? null
        : `land_plugin: the checkout has uncommitted or untracked changes:\n${fact.status}`;
    case "fast_forward":
      return fact.fastForward
        ? null
        : `land_plugin: not a fast-forward: '${branch}' has commits that ${sha} does not contain`;
    case "paths": {
      if (fact.changes.length === 0) {
        return `land_plugin: the task branch has no changes to land over '${branch}'`;
      }
      const refused = fact.changes
        .map(pathProblem)
        .filter((p): p is string => p !== undefined);
      return refused.length === 0
        ? null
        : `land_plugin refuses this commit, which may add only plain files below ${PLUGIN_DIR}/: ${refused.join("; ")}`;
    }
  }
}
