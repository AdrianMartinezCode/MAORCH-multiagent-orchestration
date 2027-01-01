// The folder a task names for its Claude agent (ADR 0073): git decides which
// repo it belongs to, so core asks through this port. Whether the agent may work
// there is the gate's call.

export interface TaskWorkspaceGateway {
  /**
   * The top of the repo `path` is in, symlinks followed; an error when the
   * folder is missing or not in a repo. A relative path is read from `root`.
   */
  repoTop(
    root: string,
    path: string,
  ): { workspace: string } | { error: string };
}
