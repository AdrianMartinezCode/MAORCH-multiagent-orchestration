// Which repo a workspace's notes belong to.

export interface ProjectRepoReader {
  /**
   * The main worktree's path when `workspace` is the top of a linked git
   * worktree; else `workspace` as given, which is also the answer when it is
   * missing or git fails. Never throws.
   */
  projectRepo(workspace: string): string;
  /** Whether `path` is the top of a git repo or worktree. Never throws. */
  isRepo(path: string): boolean;
}
