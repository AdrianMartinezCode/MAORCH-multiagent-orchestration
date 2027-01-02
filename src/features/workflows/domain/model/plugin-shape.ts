// The shapes a plugin's `workflows/` holds (docs/plan/workflow-graphs/
// w7-cutover.md, decisions 5 and 6). A shape of a plugin is named
// `<plugin>.<name>`, as its folder workflows are, so it hides no shape of anyone.

import type { GraphProblem } from "./graph-check-problem.ts";
import type { ShapeDraft } from "./shape-request.ts";

/** One workflow of a plugin: its shape, or why there is none. */
export type PluginShapeFile = {
  /** As the plugin writes it: the file or folder name. */
  readonly name: string;
  /** What it is called in the store: `<plugin>.<name>`. */
  readonly ref: string;
  /** The file or folder it is read from. */
  readonly path: string;
} & (
  | { readonly draft: ShapeDraft }
  | { readonly problems: readonly GraphProblem[] }
);

export type PluginShapes = {
  readonly plugin: string;
  /** Its `.agentbus/`. */
  readonly root: string;
  /** Its own agents and teams, which one that is not loaded yet may name. */
  readonly own: {
    readonly agents: readonly string[];
    readonly teams: readonly string[];
  };
  readonly files: readonly PluginShapeFile[];
};

/** What a sync wrote, and the workflows that did not come in. */
export type PluginSync = {
  readonly changes: readonly {
    readonly shape: string;
    readonly change: "added" | "new version" | "archived" | "restored";
  }[];
  readonly problems: readonly {
    readonly shape: string;
    readonly problem: string;
  }[];
};
