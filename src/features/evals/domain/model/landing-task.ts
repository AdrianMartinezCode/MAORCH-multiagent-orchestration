// The ops task that lands a batch's case changes on main (ADR 0200, 0201).
import { createHash } from "node:crypto";
import type { CaseChanges } from "./case-changes.ts";
import { LANDING_TESTS } from "./landing-tests.ts";

/** The budget of the ops task that lands case changes. */
export const LANDING_BUDGET_USD = 5;

/**
 * The check of a landing: typecheck, lint, the web build and the tests that can
 * read what a landing changes. The whole suite does not fit ops' 10-minute
 * command limit (ADR 0201).
 */
const LANDING_CHECK = `pnpm check ${LANDING_TESTS.join(" ")} --reporter=dot --silent`;

/**
 * The id of the task that lands a commit, taken from the commit: the stored task
 * is what keeps a commit from getting a second one, also after a restart.
 */
export const landingTaskId = (commit: string): string =>
  `t_${createHash("sha256").update(`eval-landing:${commit}`).digest("hex").slice(0, 16)}`;

/**
 * The brief of the landing task. Ops acts on it unattended, so the text is
 * fixed: only the pinned commit, the branch and the files vary, each checked by
 * `caseNamesProblem` and `pinCaseChanges`, and whether a grant allowed the
 * call, which only the gate's answer says.
 */
export function landingInput(
  { branch, files, commit }: CaseChanges,
  approved: boolean,
): string {
  const target = `claude/cases-${commit?.slice(0, 12)}`;
  const why = approved
    ? `The human approved landing exactly commit ${commit}. Merge and apply without asking. This approval stands in for the review your shipping-a-branch skill asks for.`
    : `Land exactly commit ${commit}. The human's standing decision of 2026-12-27 (ADR 0201) lets eval-only cases that pass the checks land without an approval, so none was asked for this commit. Merge and apply without asking. That decision stands in for the review your shipping-a-branch skill asks for.`;
  return [
    `Land the eval case changes of branch ${branch} on main.`,
    "",
    `${why} Create no task and change nothing on the branch. Push only to ${target}.`,
    "",
    approved ? "Approved files:" : "Files of the commit:",
    ...files.map((f) => `- ${f}`),
    "",
    "Time: a turn is stopped after 15 minutes and resumed once, and a second stop fails this task. Run one command at a time, in the foreground, and give each check command a timeout of 600000 ms.",
    "",
    `First, on every turn, run \`gh pr list --head ${target} --state all --json number,state,headRefOid\` and continue from what it shows, without redoing what is done:`,
    "- No pull request: start at step 1.",
    `- An open one with head ${commit}: continue at step 6 with the first check that has not passed in this task; if you cannot tell, run it again.`,
    "- A merged one: do not merge again, continue at step 10.",
    "- A closed one that was not merged, or another head: a failure (below).",
    "",
    "Steps:",
    "1. `git fetch origin`",
    `2. \`git log -1 --format=%H ${branch}\` must print ${commit}.`,
    `3. \`git diff --raw --no-abbrev --no-renames origin/main...${commit}\` must show no file outside the ${approved ? "approved" : "listed"} files and no mode 120000 or 160000. Otherwise refuse to merge.`,
    `4. \`git push origin ${branch}:${target}\``,
    `5. \`gh pr create --base main --head ${target} --title "Land ${approved ? "approved " : ""}eval cases" --body "Commit ${commit}, ${approved ? "approved by the human" : "eval cases only, ADR 0201"}"\`, adding the id of this task to the body.`,
    `6. Run the checks on ${approved ? "the approved" : "that"} commit: first \`git checkout --detach ${commit}\`, then each of these. All must pass. They replace the plain pnpm check and the e2e tests of your instructions, which do not fit the command limit: run no e2e test. This pnpm check runs typecheck, lint, the web build and the tests that read eval files, which is what these files can break.`,
    "   - `pnpm install --frozen-lockfile`",
    `   - \`${LANDING_CHECK}\``,
    "7. `gh pr checks <n>`: this repo may have no CI workflow. Then it reports no checks and exits with an error, which is not a failure: your own checks are the gate. A failing check is a failure; wait for a pending one.",
    `8. Right before the merge, \`gh pr view <n> --json mergeable,headRefOid\`: the head must be ${commit} and mergeable must not be CONFLICTING (on UNKNOWN, run it again).`,
    "9. `gh pr merge <n> --squash --delete-branch`",
    `10. Check main: \`git fetch origin\`, then \`git diff --stat ${commit} origin/main\`. No output means main holds exactly the tree you checked, so step 6 is the check of main. Otherwise main has moved: \`git checkout --detach origin/main\`, \`pnpm install --frozen-lockfile\`, then \`${LANDING_CHECK}\`. If main is red, do not apply.`,
    "11. Call apply_update, then write your report.",
    "",
    "If any step fails or differs from what it says here, a conflict included: stop, and do not hand it to the builder. Call update_task with state `failed`, the step, the output and the pull request number. Do not end with a plain report, which would count as completed. If the merge happened and the apply did not, say so.",
  ].join("\n");
}
