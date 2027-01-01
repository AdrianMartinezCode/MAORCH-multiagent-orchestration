import type { BranchRead } from "../../../domain/model/case-changes.ts";
import type { CaseBranchGateway } from "../../../ports/out/case-branch.gateway.ts";
import { fileErrorAt } from "./cases-at.ts";
import { branchChanges } from "./eval-git.ts";

export class GitCaseBranchGateway implements CaseBranchGateway {
  /** `dir` is the folder of the definitions' repository. */
  constructor(private readonly dir: string) {}

  changes(branch: string): BranchRead {
    return branchChanges(this.dir, branch);
  }

  contentError(commit: string, path: string): string | null {
    return fileErrorAt(this.dir, commit, path);
  }
}
