import {
  DEFAULT_FINDINGS_LIMIT,
  type Finding,
} from "../../domain/model/finding.ts";
import type { ListFindingsPort } from "../../ports/in/list-findings.port.ts";
import type { FindingRepository } from "../../ports/out/finding.repository.ts";
import type { ListFindingsQuery } from "./list-findings.query.ts";

export class ListFindingsUseCase implements ListFindingsPort {
  constructor(private readonly evalFindings: Pick<FindingRepository, "list">) {}

  execute({ filter }: ListFindingsQuery): Finding[] {
    return this.evalFindings.list({
      ...filter,
      limit: filter.limit ?? DEFAULT_FINDINGS_LIMIT,
    });
  }
}
