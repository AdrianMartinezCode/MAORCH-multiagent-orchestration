import type { BranchRead } from "../../domain/model/case-changes.ts";

/** What git says of the branch that holds a batch's case changes. */
export interface CaseBranchGateway {
  /** The branch's head and each path it changed since origin/main, with git's modes. */
  changes(branch: string): BranchRead;
  /** Why the file does not parse as it stands in `commit`, or null. */
  contentError(commit: string, path: string): string | null;
}
