// What was read of a repository, a worktree and its remote: what the rules of
// the sweep take (docs/plan/worktree-sweep/spec.md).

import type { TipFacts } from "./tip-outcome.ts";

export type Branch = { name: string; sha: string };

export type LocalRepo = {
  /** The repo's git common dir, absolute. */
  commonDir: string;
  /** As `git worktree list` has them, the main one first. */
  worktrees: {
    path: string;
    head: string | null;
    /** Short name; null when detached. */
    branch: string | null;
    locked: boolean;
  }[];
  /** Every local branch. */
  branches: Branch[];
};

export type WorktreeState = {
  head: string | null;
  branch: string | null;
  /** Tracked files with uncommitted changes. */
  changed: string[];
  /** Every untracked file. */
  untracked: string[];
  /** Ignored files; a wholly ignored folder is one entry ending in `/`. */
  ignored: string[];
  /** What only this worktree holds and would go with it, as reasons to keep. */
  own: string[];
};

export type Pr = {
  number: number;
  state: "open" | "closed" | "merged";
  head: string;
  headBranch: string;
  base: string;
  merge: string | null;
  mergedAt: number | null;
};

export type RemoteFacts = {
  /** `origin`'s URL, without credentials. */
  url: string;
  defaultBranch: string;
  defaultSha: string;
  /** Live refs from `ls-remote`, full names: branches, tags, `refs/pull/N/head`. */
  refs: Branch[];
  /** `complete` is false when the list was cut at the limit. */
  prs: { list: Pr[]; complete: boolean } | { unknown: string };
  /** True only when GitHub says so. */
  isPrivate: boolean;
};

export type TipRead = TipFacts | { unknown: string };
