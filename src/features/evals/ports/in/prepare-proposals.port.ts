import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { PreparedBatch } from "../../domain/model/proposal.ts";
import type { PrepareProposalsQuery } from "../../queries/prepare-proposals/prepare-proposals.query.ts";

/** The checks of a batch before the gate, and what the gate needs of it. */
export interface PrepareProposalsPort
  extends UseCase<PrepareProposalsQuery, PreparedBatch> {}
