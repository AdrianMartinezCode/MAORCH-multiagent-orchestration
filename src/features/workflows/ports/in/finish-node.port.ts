import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FinishNodeCommand } from "../../commands/finish-node/finish-node.command.ts";

export type FinishNodeAnswer =
  /** `own` is told only when the command asks: a step of the owner ended. */
  | { readonly kind: "stored"; readonly own?: boolean }
  /** Every problem at once, in words an agent can act on. */
  | { readonly kind: "refused"; readonly problems: readonly string[] };

export interface FinishNodePort
  extends UseCase<FinishNodeCommand, FinishNodeAnswer> {}
