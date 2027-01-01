// The pure rules of the worktree and branch sweep
// (docs/plan/worktree-sweep/spec.md): what agentbus made, what may happen to a
// commit, and what a push may carry. Reading and changing git are adapters.

import type { AgentId } from "../agent/domain/model/agent-id.ts";
import { qualified } from "../plugin/domain/model/plugin-id.ts";
import { Task } from "../task/domain/model/task.ts";

/** An instance worktree or its branch, by name. */
export type InstanceName = {
  agent: AgentId;
  thread: string;
  folder: string;
  branch: string;
};

const AGENT = qualified("[A-Za-z0-9][\\w-]*");
const THREAD_PART = /^(?:task@)?[A-Za-z0-9][\w-]{0,63}$/;
const TASK_PART = "task@";
const BRANCH_PREFIX = "agent/";

/** The thread a worktree name's thread part stands for: `task@<id>` is `task:<id>`. */
export function threadOfPart(part: string): string {
  return part.startsWith(TASK_PART)
    ? `task:${part.slice(TASK_PART.length)}`
    : part;
}

/** `<agent>@<thread>`, a folder agentbus made; null for any other name. */
export function parseWorktreeFolder(folder: string): InstanceName | null {
  const at = folder.indexOf("@");
  const agent = folder.slice(0, at);
  const part = folder.slice(at + 1);
  if (at <= 0 || !AGENT.test(agent) || !THREAD_PART.test(part)) return null;
  return {
    agent,
    thread: threadOfPart(part),
    folder,
    branch: `${BRANCH_PREFIX}${folder}`,
  };
}

/** `agent/<agent>@<thread>`, a branch agentbus made; null for any other. */
export function parseAgentBranch(branch: string): InstanceName | null {
  return branch.startsWith(BRANCH_PREFIX)
    ? parseWorktreeFolder(branch.slice(BRANCH_PREFIX.length))
    : null;
}

/** Whether a branch is in the namespace agents branch in. */
export const inAgentNamespace = (branch: string) =>
  branch.startsWith(BRANCH_PREFIX);

/**
 * A branch agentbus made, by either name: `agent/<agent>@<thread>`, or a loose
 * `agent/<agent>-…` or `agent/<agent>/…` an agent made itself. Null for any
 * other, such as a static agent's own reused `agent/<agent>`, and for one that
 * names no known agent: its origin is uncertain. A loose branch has no thread;
 * its name stands in for one, so no record is found for it.
 */
export function agentbusBranch(
  branch: string,
  agents: readonly AgentId[],
): InstanceName | null {
  const instance = parseAgentBranch(branch);
  if (instance || !inAgentNamespace(branch)) return instance;
  const folder = branch.slice(BRANCH_PREFIX.length);
  if (agents.includes(folder)) return null;
  // The longest id, so that `data-curator-x` is not `data`'s.
  const agent = agents
    .filter((id) => ["-", "/"].some((s) => folder.startsWith(`${id}${s}`)))
    .sort((a, b) => b.length - a.length)[0];
  return agent === undefined
    ? null
    : { agent, thread: folder.replaceAll("/", "-"), folder, branch };
}

/** The remote branches only the sweep pushes. */
export const SWEEP_BRANCH_PREFIX = "agentbus/";

/** The remote branch the sweep pushes to: `agentbus/<task id or thread>-<sha7>`. */
export function pushBranch(thread: string, sha: string): string {
  return `${SWEEP_BRANCH_PREFIX}${Task.idOf(thread) ?? thread}-${sha.slice(0, 7)}`;
}

/** A URL with a host: `scheme://[user@]host/path` or `user@host:path`. */
const HOSTED =
  /^(?:(?:ssh|https?|git):\/\/(?:[^/]*@)?([^/@]+)\/|[^/@]+@([^/:]+):)(.+?)(?:\.git)?\/*$/;

/**
 * Whether two remote URLs name one repository: the ssh and https forms of a
 * hosted one do. Anything else, such as a local path, must be the same text.
 */
export function sameRepo(a: string, b: string): boolean {
  const address = (url: string) => {
    const [, host, scpHost, path] = HOSTED.exec(url) ?? [];
    return path ? `${(host ?? scpHost)?.toLowerCase()}/${path}` : url;
  };
  return address(a) === address(b);
}

export type PrRef = { number: number; state: "open" | "closed" | "merged" };

/** What was read about one commit: a worktree's HEAD or an `agent/` branch tip. */
export type TipFacts = {
  /** Reachable from the live default branch. */
  onDefault: boolean;
  /** Its changes are on the default branch by squash or rebase. */
  landed: boolean;
  /** A PR whose head holds the tip; "unknown" when GitHub could not be asked. */
  pr: PrRef | null | "unknown";
  /** A ref that `git ls-remote` lists right now holds the tip. */
  onRemote: boolean;
  /** A live remote branch that holds the tip; `exact` when the tip is its head. */
  remoteBranch: { name: string; exact: boolean } | null;
  /** The net change against the merge base is empty. */
  noChange: boolean;
  /** Another agentbus tip that holds this one. */
  outerTip: string | null;
  /** The human's own local branches that hold the tip. */
  localBranches: string[];
};

export type Outcome =
  | { action: "remove"; reason: string }
  | { action: "open-pr"; branch: string; reason: string }
  | { action: "push-pr"; reason: string }
  | { action: "wait"; for: string; reason: string }
  | { action: "keep"; reason: string };

const remove = (reason: string): Outcome => ({ action: "remove", reason });
const keep = (reason: string): Outcome => ({ action: "keep", reason });

/** What may happen to a commit; the first row of the spec's table that matches. */
export function tipOutcome(tip: TipFacts): Outcome {
  if (tip.onDefault) return remove("on the default branch");
  if (tip.landed) return remove("landed on the default branch");
  if (tip.pr === "unknown") return keep("pull requests could not be listed");
  if (tip.pr) {
    // A PR in any state counts as decided: never push these commits again.
    const { state, number } = tip.pr;
    return tip.onRemote
      ? remove(`on the remote, in ${state} PR #${number}`)
      : keep(`in ${state} PR #${number}, but no longer on the remote`);
  }
  if (tip.noChange) return keep("no net change against the default branch");
  const remote = tip.remoteBranch;
  if (remote?.exact) {
    return {
      action: "open-pr",
      branch: remote.name,
      reason: `on remote branch ${remote.name}, with no PR`,
    };
  }
  if (remote) return keep(`inside remote branch ${remote.name}, with no PR`);
  if (tip.outerTip !== null) {
    return {
      action: "wait",
      for: tip.outerTip,
      reason: `held by ${tip.outerTip.slice(0, 7)}, which goes first`,
    };
  }
  if (tip.localBranches.length > 0) {
    return keep(`in your local branch ${tip.localBranches.join(", ")}`);
  }
  return { action: "push-pr", reason: "on no remote" };
}

/** The local copy goes only when every one of its tips may. */
export function removable(outcomes: readonly Outcome[]): boolean {
  return outcomes.length > 0 && outcomes.every((o) => o.action === "remove");
}

/** A file in one commit; null when the commit does not have it. */
export type FileState = { mode: string; blob: string } | null;

/**
 * The default branch commit at which every file the tip changed is as in the
 * tip, or null. `changed` is the tip's net change against the merge base;
 * `commits` are the first-parent commits after it, oldest first, each with the
 * files it changed.
 */
export function landedCommit(
  changed: ReadonlyMap<string, FileState>,
  commits: Iterable<{ sha: string; files: ReadonlyMap<string, FileState> }>,
): string | null {
  if (changed.size === 0) return null;
  // At the merge base every changed file differs from the tip, so none matches.
  const matched = new Set<string>();
  for (const commit of commits) {
    for (const [path, state] of commit.files) {
      const want = changed.get(path);
      if (want === undefined) continue;
      if (want?.blob === state?.blob && want?.mode === state?.mode) {
        matched.add(path);
      } else {
        matched.delete(path);
      }
    }
    if (matched.size === changed.size) return commit.sha;
  }
  return null;
}

/** A merged PR as GitHub lists it, with what git says about it. Times in ms. */
export type MergedPr = {
  number: number;
  base: string;
  containsTip: boolean;
  mergeOnDefault: boolean;
  mergedAt: number;
};

/** The merged PR that landed a tip committed at `committedAt`, or null. */
export function landedPr(
  committedAt: number,
  prs: readonly MergedPr[],
  defaultBranch: string,
): number | null {
  const found = prs.find(
    (pr) =>
      pr.base === defaultBranch &&
      pr.containsTip &&
      pr.mergeOnDefault &&
      committedAt <= pr.mergedAt,
  );
  return found?.number ?? null;
}

/** A commit a push would publish. */
export type OutgoingCommit = {
  sha: string;
  message: string;
  /** Files it adds or changes. */
  paths: string[];
  /** Lines it adds. */
  added: string[];
};

// No other `@` before the path: otherwise the host is what follows the last one.
const ONE_AT = /(?![^\s/?#'"`]*@)/.source;
// `http://localhost:3000@evil.com/` is how a URL check is tested: a loopback
// name as the user, and a port or one letter as the password.
const LOOK_ALIKE = /(?:localhost|127\.0\.0\.1):(?:\d{1,5}|[a-z])@/.source;
// Hosts reserved for examples (RFC 2606). Not `.test` or `localhost`: a password
// for a local development server can be a real one.
const EXAMPLE_HOST =
  /(?:[a-z0-9-]+\.)*(?:example\.(?:com|net|org)|example|invalid)(?::\d+)?\.?(?=$|[/?#\s'"`)\]>])/
    .source;
// A placeholder (`${token}`, `<password>`, `***`, a format's `{}`) is not a
// password. A variable name is in capitals, whatever the flags of the whole
// pattern say.
const STAND_IN = String.raw`(?-i:\$[A-Z_]+)|<[\w-]+>|#?\{[\w.-]*\}|\*+`;
// `${PW:-secret}` holds a password, so a `${` passes only when no default is
// written out. A default that opens another `${` is read in turn.
const DEFAULT = /\w+:?[-=]/.source;
const NO_LITERAL = String.raw`\$\{(?!(?:${DEFAULT}\$\{)*${DEFAULT}(?!\}|\$\{\w|(?:${STAND_IN})\}))`;
const PLACEHOLDER = `${NO_LITERAL}|(?:${STAND_IN})@`;

// The scheme is not read: `${P}://` has none to see, and `curl -x` or a shell's
// `:-` glued to it must not hide the URL.
const AUTHORITY = /:\/\//.source;
// The user may be an e-mail address. Only its first `@` can start the second
// part, so a long line has one way to be split and stays fast.
const USER_AND_COLON = /[^\s/:@'"`]*(?:@[^\s/:?#'"`]*)?:/.source;

const URL_PASSWORD = new RegExp(
  [
    AUTHORITY,
    `(?!${LOOK_ALIKE}${ONE_AT})`,
    USER_AND_COLON,
    `(?!${PLACEHOLDER})`,
    /[^\s/@'"`]+@/.source,
    `(?!${EXAMPLE_HOST})`,
  ].join(""),
  "i",
);

// A token as the user, with no password: 20 or more characters holding a letter
// and a digit. `git` or a person's name is not one.
const URL_TOKEN = new RegExp(
  [
    AUTHORITY,
    /(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{20,}:?@/.source,
    `(?!${EXAMPLE_HOST})`,
  ].join(""),
  "i",
);

// A key may follow a word character that is no part of a word: the end of a
// written escape (`\n`, `\u0022`, `%3D`) or of a shell default (`${K:-`).
const BEFORE_A_WORD =
  /\\(?:[nrt]|x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4})|%[0-9A-Fa-f]{2}|:-|\$\{\w+-/
    .source;

/** `pattern` where it starts a word: no character of `word` is part of it. */
const startingWord = (word: RegExp, pattern: RegExp) =>
  new RegExp(
    `(?:(?<!${word.source})|(?<=${BEFORE_A_WORD}))(?:${pattern.source})`,
    pattern.flags,
  );

const SECRETS: readonly [string, RegExp][] = [
  ["a private key", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/],
  [
    "an AWS key",
    startingWord(/[A-Z0-9]/, /(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9])/),
  ],
  // `sk-` also ends words like "task-", so it must start one.
  ["an API key", startingWord(/[\w-]/, /(?:sk-|gsk_)[\w-]{20,}/)],
  ["a GitHub token", /gh[opusr]_[A-Za-z0-9]{30,}|github_pat_\w{22,}/],
  [
    "an access token",
    /xox[abprs]-[\w-]{10,}|AIza[\w-]{35}|glpat-[\w-]{20,}|npm_[A-Za-z0-9]{36}/,
  ],
  [
    "a payment or webhook key",
    startingWord(
      /[A-Za-z0-9]/,
      /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}|whsec_[A-Za-z0-9+/=]{24,}/,
    ),
  ],
  [
    "a service token",
    // Hugging Face, PyPI, DigitalOcean, Shopify and SendGrid.
    startingWord(
      /[A-Za-z0-9]/,
      /hf_[A-Za-z0-9]{30,}|pypi-AgEIcHlwaS5vcmc[\w-]{50,}|dop_v1_[a-f0-9]{64}|shp(?:at|ss|ca|pa)_[a-fA-F0-9]{32}|SG\.[\w-]{22}\.[\w-]{43}/,
    ),
  ],
  [
    "a Google or Slack credential",
    startingWord(
      /[A-Za-z0-9]/,
      /GOCSPX-[\w-]{28}|ya29\.[\w-]{30,}|xapp-\d-[A-Z0-9]+-\d+-[a-f0-9]{32,}/,
    ),
  ],
  [
    "a chat webhook or bot token",
    /hooks\.slack\.com\/services\/T\w+\/B\w+\/\w{20,}|discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]{60,}/,
  ],
  ["a chat webhook or bot token", startingWord(/\d/, /\d{8,10}:AA[\w-]{33}/)],
  [
    "a cloud storage key",
    // `:-`, `:=`, `-` and `=` give a value too, and so does a shell default.
    /aws_secret_access_key["']?\s*(?::?[-=]|:)\s*["']?(?:\$\{\w+:?[-=])?[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+])|AccountKey=(?:\$\{\w+:?[-=])?[A-Za-z0-9+/]{86}==/i,
  ],
  [
    "a signed token (JWT)",
    startingWord(/[\w-]/, /eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{20,}/),
  ],
  ["a password in a URL", URL_PASSWORD],
  ["a token in a URL", URL_TOKEN],
];

// An environment file is `.env`, `.env.<name>` or `<name>.env`; an example is
// not one.
const SECRET_FILE =
  /(?:^|\/)(?:\.env(?!\.(?:example|sample|template|dist)$)(?:\.[^/]+)?|[^/]+(?<!(?<![a-z])(?:example|sample|template|dist))\.env|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]+\.(?:pem|key|p12|pfx|keystore)|\.npmrc|\.netrc|\.pypirc|\.git-credentials|\.aws\/credentials|(?:[^/]*(?<!(?<![a-z])(?:example|sample|template|dist))\.)?(?:credentials\.json|secrets\.(?:json|ya?ml)))$/i;

const wholeName = (name: string) =>
  startingWord(
    /[A-Za-z0-9]/,
    new RegExp(
      `${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9])`,
      "i",
    ),
  );

/** Where a push goes: what it must not publish depends on it. */
export type PushTarget = {
  isPrivate: boolean;
  otherRepos: readonly string[];
};

/** What must not be published: secrets and, in public, other repos' names. */
function patternsFor(repo: PushTarget): [string, RegExp][] {
  const names: [string, RegExp][] = repo.isPrivate
    ? []
    : repo.otherRepos
        .filter((name) => name !== "")
        .map((name) => [`the name of repository ${name}`, wholeName(name)]);
  return [...SECRETS, ...names];
}

/** Why the commits must not be pushed, or null. Never quotes a secret. */
export function scanOutgoing(
  commits: readonly OutgoingCommit[],
  repo: PushTarget,
): string | null {
  const patterns = patternsFor(repo);
  for (const commit of commits) {
    const at = `commit ${commit.sha.slice(0, 7)}`;
    const file = commit.paths.find((path) => SECRET_FILE.test(path));
    if (file !== undefined) return `${at} holds the secret file ${file}`;
    const texts = [commit.message, ...commit.paths, ...commit.added];
    const found = patterns.find(([, re]) => texts.some((t) => re.test(t)));
    if (found) return `${at} holds ${found[0]}`;
  }
  return null;
}

const HUNT_TEAM = "bughunt";
const HUNT_AGENTS: ReadonlySet<AgentId> = new Set([
  "bughunt-lead",
  "bug-crawler",
]);
// A file in a `bughunt/` folder (a hunt's run folder, its reports or its
// reproductions), a brief of the bug-hunt workflow, or a request to reproduce
// or refute bug reports.
const HUNT_TEXT =
  /(?<![\w-])bughunt\/[\w-]|^\s*Workflow: bug-hunt(?![\w-])|\b(?:reproduc|refut)\w*[^\n]{0,80}\bbug reports?\b|\bbug reports?\b[^\n]{0,80}\b(?:reproduc|refut)/i;

/**
 * Whether a task or message is a bug hunt's: by who got it or asked for it, or
 * by what it asks. The wording is a net for hunts run without the team; it can
 * only keep more, and a request worded another way gets past it.
 */
export function fromBugHunt(work: {
  agent: AgentId;
  team?: string | null | undefined;
  /** Who asked for a task: one made from a chat has no parent to tell it by. */
  requestedBy?: string;
  text: string;
}): boolean {
  return (
    work.team === HUNT_TEAM ||
    HUNT_AGENTS.has(work.agent) ||
    HUNT_AGENTS.has(work.requestedBy ?? "") ||
    HUNT_TEXT.test(work.text)
  );
}

/** A plugin agent's id names its plugin, which may be private. */
const shownAgent = (agent: AgentId) => agent.replace(/^[a-z0-9-]+\./, "");

/**
 * Why the names a push publishes must not be, or null: what varies in the
 * branch name and the PR text, not their fixed words.
 */
export function scanPublished(
  input: { agent: AgentId; thread: string; title?: string },
  repo: PushTarget,
): string | null {
  const texts = [
    Task.idOf(input.thread) ?? input.thread,
    shownAgent(input.agent),
    input.title ?? "",
  ];
  const found = patternsFor(repo).find(([, re]) =>
    texts.some((text) => re.test(text)),
  );
  return found
    ? `the branch name or pull request text holds ${found[0]}`
    : null;
}

/** The draft PR's title and body; never the task's text. */
export function prText(input: {
  agent: AgentId;
  thread: string;
  commits: number;
  subject: string;
  /** A loose branch's name, shown instead of the thread it does not have. */
  branch?: string;
}): { title: string; body: string } {
  const task = Task.idOf(input.thread);
  const thread = task ? `- Task: ${task}` : `- Thread: ${input.thread}`;
  return {
    title: input.subject,
    body: [
      "Opened by the agentbus worktree sweep for commits that had no pull request.",
      "",
      `- Agent: ${shownAgent(input.agent)}`,
      input.branch ? `- Branch: ${input.branch}` : thread,
      `- Commits: ${input.commits}`,
    ].join("\n"),
  };
}
