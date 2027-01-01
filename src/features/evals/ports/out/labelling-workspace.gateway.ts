// The folder a labelling task works in. Evals asks through a port of its own:
// it makes its task itself, with a root that it already holds.

export interface LabellingWorkspaceGateway {
  /**
   * The top of the repo `path` is in, symlinks followed; an error when the
   * folder is missing or not in a repo. A relative path is read from `root`.
   */
  repoTop(
    root: string,
    path: string,
  ): { workspace: string } | { error: string };
}
