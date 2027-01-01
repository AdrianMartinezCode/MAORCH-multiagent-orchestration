// The versions of the repository a run reads its cases from (ADR 0168 §2).
import type { EvalCase } from "../../domain/model/case.ts";

export interface EvalVersionGateway {
  /**
   * The commit the repo of `dir` is at (what its case files are read from), its
   * tree, and whether `dir` holds uncommitted changes (ADR 0168 §2).
   */
  version(dir: string): {
    sha: string | null;
    tree?: string | null;
    dirty: boolean;
  };
  /** Paths changed in `dir` against `baseSha`: commits, edits and new files. */
  changedFiles(dir: string, baseSha: string): Promise<string[]>;
  /**
   * The cases of `target` at a git ref of the server repository, with the commit
   * and the tree they came from; the error says why the ref could not be read.
   */
  casesAt(
    ref: string,
    target: string,
  ): { cases: EvalCase[]; sha: string; tree: string } | { error: string };
}
