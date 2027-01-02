// Reads the self-measures of the evals team (ADR 0162 §7). The arithmetic is in
// domain/model/self-measures.ts.

import type { ListPluginsPort } from "../../../../core/plugin/ports/in/list-plugins.port.ts";
import { ListPluginsQuery } from "../../../../core/plugin/queries/list-plugins/list-plugins.query.ts";
import { calibrationRows } from "../../domain/model/calibration.ts";
import {
  type SelfMeasures,
  selfMeasures,
} from "../../domain/model/self-measures.ts";
import type { GetSelfMeasuresPort } from "../../ports/in/get-self-measures.port.ts";
import type { CaseRepository } from "../../ports/out/case.repository.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { FindingRepository } from "../../ports/out/finding.repository.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { ProposalRepository } from "../../ports/out/proposal.repository.ts";
import type { GetSelfMeasuresQuery } from "./get-self-measures.query.ts";

export class GetSelfMeasuresUseCase implements GetSelfMeasuresPort {
  constructor(
    private readonly proposals: Pick<ProposalRepository, "list">,
    private readonly findings: Pick<FindingRepository, "list">,
    private readonly runs: Pick<EvalRunRepository, "costs">,
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly judged: Pick<JudgedItemReader, "items">,
    private readonly cases: CaseRepository,
    private readonly listPlugins: ListPluginsPort,
  ) {}

  execute({ since }: GetSelfMeasuresQuery): SelfMeasures {
    const proposals = this.proposals
      .list()
      .filter((p) => since === undefined || p.createdAt >= since);
    const findings = this.findings.list({
      ...(since !== undefined && { since }),
    });
    const calibration = calibrationRows(
      this.labels.list(),
      this.judged.items({}),
    );
    const { plugins } = this.listPlugins.execute(new ListPluginsQuery());
    return selfMeasures({
      proposals,
      findings,
      calibration,
      caseSources: this.cases
        .all(plugins)
        .flatMap((c) => (c.source ? [c.source] : [])),
      runCosts: this.runs.costs(since),
    });
  }
}
