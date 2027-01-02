// A workflow of a plugin as its listing and its validation show it.

export type PluginWorkflow = {
  /** The file or folder name. */
  readonly name: string;
  /** What it is called as a shape; null when there is none. */
  readonly shape: string | null;
  /** The file or folder. */
  readonly path: string;
  /** Why there is none. */
  readonly problems: readonly {
    readonly at: string;
    readonly problem: string;
  }[];
};
