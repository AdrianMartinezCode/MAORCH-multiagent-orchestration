import type { EvalVersionGateway } from "../../../ports/out/eval-version.gateway.ts";
import { casesAtOf } from "./cases-at.ts";
import { GitEvalGit } from "./eval-git.ts";

/** Versions and changes of `GitEvalGit`, and the cases of a ref of the repo of `definitionsDir`. */
export class GitEvalVersionGateway
  extends GitEvalGit
  implements EvalVersionGateway
{
  readonly casesAt: EvalVersionGateway["casesAt"];

  constructor(definitionsDir: string) {
    super();
    this.casesAt = casesAtOf(definitionsDir);
  }
}
