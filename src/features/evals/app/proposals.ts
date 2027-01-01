// `propose_change` (ADR 0162 §6, E4): one batched call that asks the human
// once for every proposal and case change of a review; case changes alone are
// allowed without asking (ADR 0200), except in a tainted thread. The call is
// parsed, its owning leads and payload hash are worked out before the gate, and
// only after its allow does `executeProposals` record the rows and make the
// tasks.
import { createHash } from "node:crypto";
import type { Caller } from "../../../core/shared/caller.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../core/shared/id.generator.ts";
import type { TaskChange } from "../../../core/task/domain/model/task-change.ts";
import { LANDING_TESTS } from "../domain/model/landing-tests.ts";
import type { ProposalRepository } from "../ports/out/proposal.repository.ts";

/** Who owns a target nobody leads: the ops agent. */
export const FALLBACK_LEAD = "ops";

export type ProposedChange = {
  /** An agent id or `team:<id>`. */
  target: string;
  change: string;
  /** Finding ids it answers. */
  findings: string[];
  /** Run ids that show the problem; the first is the proposal's `before_run`. */
  evidenceRuns: string[];
  /** The target's owning lead; `prepare` fills it in. */
  lead?: string;
};

/**
 * The designer's case changes: the branch that holds them and the files it
 * changed. `prepare` fills in `commit`, the head of the branch it checked.
 */
export type CaseChanges = { branch: string; files: string[]; commit?: string };

/** What `prepare` reads of the case changes' branch. */
type CaseBranch = {
  /** The branch's head and each path it changed since origin/main, with git's modes. */
  branchChanges: (branch: string) =>
    | {
        commit: string;
        changes: { path: string; oldMode: string; newMode: string }[];
      }
    | { error: string };
  /** Why the file does not parse as it stands in `commit`, or null. */
  contentError: (commit: string, path: string) => string | null;
};

export type ProposeChange = {
  kind: "propose_change";
  proposals: ProposedChange[];
  caseChanges?: CaseChanges;
  /** The sorted, distinct owning leads; `prepare` fills it in. */
  leads?: string[];
  /** A hash of the payload, so a grant covers exactly this batch. */
  hash?: string;
};

type TeamLike = { id: string; lead: string; members: readonly string[] };

const TEAM_PREFIX = "team:";

/**
 * The lead who owns a change to `target`: the lead of the team the agent is in,
 * the lead of `team:<id>`, or `ops` for an agent in no team. Null for a team
 * that does not exist.
 */
export function owningLead(
  teams: readonly TeamLike[],
  target: string,
): string | null {
  if (target.startsWith(TEAM_PREFIX)) {
    const id = target.slice(TEAM_PREFIX.length);
    return teams.find((t) => t.id === id)?.lead ?? null;
  }
  return teams.find((t) => t.members.includes(target))?.lead ?? FALLBACK_LEAD;
}

const text = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";
const list = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.every(text);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether a case file path points into the held-out cases, which no proposal names (ADR 0167). */
const heldOutPath = (file: string) =>
  file
    .split("/")
    .some((part) => part === "evals-holdout" || part === "holdout");

// The branch and file names end up in a task an agent lands unattended, so
// they can carry no space, newline or shell syntax. Without the `m` flag, `$`
// matches only at the very end, never before a trailing newline.
const CASE_BRANCH = /^agent\/[A-Za-z0-9_][A-Za-z0-9_@-]*$/;
const MAX_BRANCH = 120;
const SEGMENT = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;
const MAX_FILE = 200;
const EVAL_FOLDERS =
  /^((agents|teams)\/[^/]+\/evals|evals\/(fixtures|rubrics))\//;

/** Whether a case file is a plain path below an eval folder. */
const caseFilePath = (file: string) =>
  file.length <= MAX_FILE &&
  EVAL_FOLDERS.test(file) &&
  file
    .split("/")
    .every((part) => SEGMENT.test(part) && part !== "." && part !== "..");

/** The case changes of a call, their names checked as sent: nothing is trimmed. */
function parseCaseChanges(
  value: unknown,
): { caseChanges: CaseChanges } | { error: string } {
  if (!isObject(value) || !text(value.branch) || !list(value.files)) {
    return {
      error:
        "propose_change: 'case_changes' needs a non-empty 'branch' and a non-empty list 'files'",
    };
  }
  const { branch, files } = value;
  if (branch.length > MAX_BRANCH || !CASE_BRANCH.test(branch)) {
    return {
      error: `propose_change: branch ${JSON.stringify(branch)} must be 'agent/' and letters, digits, '_', '@' or '-', at most ${MAX_BRANCH} characters`,
    };
  }
  const held = files.find(heldOutPath);
  if (held !== undefined) {
    return {
      error: `propose_change: ${JSON.stringify(held)} is in a held-out folder; held-out cases are never proposed`,
    };
  }
  const bad = files.find((f) => !caseFilePath(f));
  if (bad !== undefined) {
    return {
      error: `propose_change: file ${JSON.stringify(bad)} must be below agents/<id>/evals/, teams/<id>/evals/, evals/fixtures/ or evals/rubrics/, with only letters, digits, '.', '_' and '-' in each part, at most ${MAX_FILE} characters`,
    };
  }
  const twice = files.find((f, i) => files.indexOf(f) !== i);
  if (twice !== undefined) {
    return { error: `propose_change: file '${twice}' is named twice` };
  }
  return { caseChanges: { branch, files } };
}

/**
 * Parses the tool call; every proposal needs a target, a change, findings and
 * evidence runs. A batch may hold only case changes (ADR 0168 §4): there is no
 * behaviour proposal to back with a run.
 */
export function parseProposeChange(
  args: Record<string, unknown>,
): { action: ProposeChange } | { error: string } {
  const { case_changes } = args;
  const proposals = args.proposals ?? [];
  if (!Array.isArray(proposals)) {
    return { error: "propose_change: 'proposals' must be a list" };
  }
  const hasCases = case_changes !== undefined && case_changes !== null;
  if (proposals.length === 0 && !hasCases) {
    return {
      error:
        "propose_change needs a non-empty list 'proposals' or 'case_changes'",
    };
  }
  const parsed: ProposedChange[] = [];
  for (const [i, p] of proposals.entries()) {
    const at = `proposals[${i}]`;
    if (!isObject(p))
      return { error: `propose_change: ${at} must be an object` };
    if (!text(p.target) || !text(p.change)) {
      return {
        error: `propose_change: ${at} needs a non-empty 'target' and 'change'`,
      };
    }
    if (!list(p.findings)) {
      return {
        error: `propose_change: ${at} needs a non-empty list 'findings' of finding ids`,
      };
    }
    if (!list(p.evidence_runs)) {
      return {
        error: `propose_change: ${at} needs a non-empty list 'evidence_runs' of run ids`,
      };
    }
    parsed.push({
      target: p.target.trim(),
      change: p.change.trim(),
      findings: p.findings.map((f) => f.trim()),
      evidenceRuns: p.evidence_runs.map((r) => r.trim()),
    });
  }
  let caseChanges: CaseChanges | undefined;
  if (hasCases) {
    const made = parseCaseChanges(case_changes);
    if ("error" in made) return made;
    caseChanges = made.caseChanges;
  }
  return {
    action: {
      kind: "propose_change",
      proposals: parsed,
      ...(caseChanges && { caseChanges }),
    },
  };
}

/** Git's modes of a symlink and of a submodule, and of a path that is not there. */
const LINK_MODES = ["120000", "160000"];
const NO_FILE = "000000";

const named = (paths: readonly string[]) =>
  paths.map((p) => JSON.stringify(p)).join(", ");

/**
 * What lands must be what was checked, and what the human approves when asked,
 * so the branch's commit is pinned: it must change exactly the listed files,
 * none a symlink or submodule, and each case or rubric file must parse as it
 * stands in that commit. With no approval this is the only guard before ops.
 */
function pinCaseChanges(
  { branch, files }: CaseChanges,
  known: CaseBranch,
): { caseChanges: CaseChanges } | { error: string } {
  const refuse = (why: string) => ({ error: `propose_change: ${why}` });
  const held = known.branchChanges(branch);
  if ("error" in held) return refuse(held.error);
  const { commit, changes } = held;
  if (changes.length === 0) {
    return refuse(`branch '${branch}' changes nothing since origin/main`);
  }
  const links = changes.filter((c) =>
    [c.oldMode, c.newMode].some((mode) => LINK_MODES.includes(mode)),
  );
  if (links.length > 0) {
    return refuse(
      `branch '${branch}' changes a symlink or submodule: ${named(links.map((c) => c.path))}`,
    );
  }
  const changed = changes.map((c) => c.path);
  const unlisted = changed.filter((p) => !files.includes(p));
  const unchanged = files.filter((f) => !changed.includes(f));
  if (unlisted.length > 0 || unchanged.length > 0) {
    const wrong = [
      ...(unlisted.length > 0 ? [`not listed: ${named(unlisted)}`] : []),
      ...(unchanged.length > 0
        ? [`listed but not changed: ${named(unchanged)}`]
        : []),
    ].join("; ");
    return refuse(
      `'files' must be exactly what branch '${branch}' changes; ${wrong}`,
    );
  }
  for (const { path, newMode } of changes) {
    if (newMode === NO_FILE) continue;
    const problem = known.contentError(commit, path);
    if (problem !== null) return refuse(problem);
  }
  return { caseChanges: { branch, files, commit } };
}

/**
 * Checks each target, evidence run and the case changes' branch, and adds what
 * the gate needs: every proposal's owning lead, the sorted distinct leads, the
 * branch's commit and a hash of the payload. Case changes alone are refused for
 * a commit the human already rejected: the gate would let them land unasked.
 */
export function prepareProposeChange(
  action: ProposeChange,
  known: {
    teams: readonly TeamLike[];
    hasAgent: (id: string) => boolean;
    runExists: (id: string) => boolean;
    /** The stored arguments of each request the human rejected: the prepared action. */
    rejected: () => readonly Record<string, unknown>[];
  } & CaseBranch,
): { action: ProposeChange } | { error: string } {
  const proposals: ProposedChange[] = [];
  for (const p of action.proposals) {
    const lead = owningLead(known.teams, p.target);
    const exists = p.target.startsWith(TEAM_PREFIX)
      ? lead !== null
      : known.hasAgent(p.target);
    if (!exists || lead === null) {
      return { error: `no agent or team '${p.target}'` };
    }
    const missing = p.evidenceRuns.find((r) => !known.runExists(r));
    if (missing !== undefined) return { error: `no run ${missing}` };
    proposals.push({ ...p, lead });
  }
  let caseChanges: CaseChanges | undefined;
  if (action.caseChanges) {
    const pinned = pinCaseChanges(action.caseChanges, known);
    if ("error" in pinned) return pinned;
    caseChanges = pinned.caseChanges;
    const commit = caseChanges.commit as string;
    const rejected = () =>
      known
        .rejected()
        .some(
          (a) => isObject(a.caseChanges) && a.caseChanges.commit === commit,
        );
    if (proposals.length === 0 && rejected()) {
      return {
        error: `propose_change: the human rejected a batch holding commit ${commit}; do not send these cases again alone`,
      };
    }
  }
  const leads = [...new Set(proposals.map((p) => p.lead as string))].sort();
  const hash = createHash("sha256")
    .update(JSON.stringify({ proposals, caseChanges: caseChanges ?? null }))
    .digest("hex")
    .slice(0, 16);
  return {
    action: {
      ...action,
      proposals,
      ...(caseChanges && { caseChanges }),
      leads,
      hash,
    },
  };
}

/** The action as the Prolog list the rules match on: the leads and the payload hash. */
export const proposeTerm = (action: ProposeChange): string[] => [
  "propose_change",
  JSON.stringify(action.leads ?? []),
  action.hash ?? "",
];

/** The task a proposal's owning lead gets. */
const taskInput = (id: string, p: ProposedChange): string =>
  [
    `The evals team proposes a change to ${p.target} (proposal ${id}), approved by the human:`,
    "",
    p.change,
    "",
    `Findings: ${p.findings.join(", ")}`,
    `Evidence runs: ${p.evidenceRuns.join(", ")}`,
  ].join("\n");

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
const landingTaskId = (commit: string) =>
  `t_${createHash("sha256").update(`eval-landing:${commit}`).digest("hex").slice(0, 16)}`;

/**
 * The brief of the landing task. Ops acts on it unattended, so the text is
 * fixed: only the pinned commit, the branch and the files vary, each checked by
 * `parseCaseChanges` and `pinCaseChanges`, and whether a grant allowed the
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

/**
 * After the gate's allow: records each proposal as `approved` and makes the task
 * for its owning lead, and one task for ops that lands the case changes, unless
 * the commit already has one (`landingState` then says what became of it).
 * Returns the task ops for the turn to queue; nothing is written when a proposal
 * has no lead, that is, was never prepared.
 */
export function executeProposals(
  deps: {
    evalProposals: Pick<ProposalRepository, "add">;
    ids: Pick<IdGenerator, "uuid" | "taskId">;
    clock: Pick<Clock, "now">;
    /** A task's state, or undefined when there is none. */
    taskState: (id: string) => string | undefined;
  },
  action: ProposeChange,
  base: {
    requestedBy: Caller;
    parentTaskId?: string;
    replyThread?: string;
    cause?: string;
  },
  /** The budget cap of a new task for this agent, as `executeTask` works it out. */
  budgetFor: (agent: string) => number | undefined = () => undefined,
  /** Whether a grant of the human allowed this call. */
  approved = false,
): {
  proposalIds: string[];
  ops: TaskChange[];
  landingTask?: string;
  landingState?: string;
} {
  if (
    action.hash === undefined ||
    action.proposals.some((p) => p.lead === undefined)
  ) {
    throw new Error(
      "propose_change was not prepared: no hash or a proposal has no lead",
    );
  }
  const now = new Date(deps.clock.now()).toISOString();
  const proposalIds: string[] = [];
  const ops: TaskChange[] = [];
  for (const p of action.proposals) {
    const lead = p.lead as string;
    const id = deps.ids.uuid();
    const taskId = deps.ids.taskId();
    deps.evalProposals.add({
      id,
      target: p.target,
      findings: p.findings,
      change: p.change,
      evidence: p.evidenceRuns,
      status: "approved",
      taskId,
      beforeRun: p.evidenceRuns[0] ?? null,
      afterRun: null,
      outcome: null,
      createdAt: now,
      updatedAt: now,
    });
    const budgetUsd = budgetFor(lead);
    ops.push({
      op: "create",
      id: taskId,
      agent: lead,
      input: taskInput(id, p),
      ...base,
      ...(budgetUsd !== undefined && { budgetUsd }),
    });
    proposalIds.push(id);
  }
  if (!action.caseChanges) return { proposalIds, ops };
  // `human`: ops takes tasks from the human and outside sessions only. No
  // parent, reply thread or cause, so no agent hears of it.
  const landingTask = landingTaskId(action.caseChanges.commit as string);
  const landingState = deps.taskState(landingTask);
  if (landingState !== undefined) {
    return { proposalIds, ops, landingTask, landingState };
  }
  ops.push({
    op: "create",
    id: landingTask,
    agent: FALLBACK_LEAD,
    input: landingInput(action.caseChanges, approved),
    requestedBy: "human",
    budgetUsd: LANDING_BUDGET_USD,
  });
  return { proposalIds, ops, landingTask };
}
