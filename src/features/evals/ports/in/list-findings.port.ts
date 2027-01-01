import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Finding } from "../../domain/model/finding.ts";
import type { ListFindingsQuery } from "../../queries/list-findings/list-findings.query.ts";

/** Findings, newest first. */
export interface ListFindingsPort
  extends UseCase<ListFindingsQuery, Finding[]> {}
