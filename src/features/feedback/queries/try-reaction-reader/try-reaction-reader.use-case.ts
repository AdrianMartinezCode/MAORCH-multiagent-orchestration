// The dry run (ADR 0172): what the reader would rate in past transcripts.
// Each message with candidate tasks is read, one call after the other, and
// nothing is written; a message with no candidate makes no call.

import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import {
  type DryRunLine,
  type DryRunReport,
  dryRunLine,
  dryRunReport,
} from "../../domain/model/dry-run-report.ts";
import { candidatesAmong } from "../../domain/model/reaction-candidates.ts";
import type { TryReactionReaderPort } from "../../ports/in/try-reaction-reader.port.ts";
import type { ReactionReaderGateway } from "../../ports/out/reaction-reader.gateway.ts";
import type { TryReactionReaderQuery } from "./try-reaction-reader.query.ts";

export class TryReactionReaderUseCase implements TryReactionReaderPort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly reader: ReactionReaderGateway,
  ) {}

  async execute({
    transcripts,
    model,
  }: TryReactionReaderQuery): Promise<DryRunReport> {
    const lines: DryRunLine[] = [];
    for (const t of transcripts) {
      const tasks: Task[] = [];
      for (const id of new Set(t.tasks)) {
        const [task] = this.findTaskChain.execute(new FindTaskChainQuery(id));
        if (task) tasks.push(task);
      }
      for (const m of t.messages) {
        const candidates = candidatesAmong(tasks, m);
        if (candidates.length === 0) continue;
        const answer = await this.reader.read({
          text: m.text,
          candidates,
          model,
        });
        lines.push(dryRunLine(answer));
      }
    }
    return dryRunReport(lines);
  }
}
