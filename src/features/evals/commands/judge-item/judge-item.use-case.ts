// The judge grader (ADR 0162 §5): one rubric on one finished task, as a task to
// `eval-judge`, so the gate, audit and trace record the call and its budget caps
// it. A verdict seen before for the same rubric version, judge model, task and
// result is reused and costs nothing.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import { DomainError } from "../../../../core/shared/domain.error.ts";
import { CreateTaskCommand } from "../../../../core/task/commands/create-task/create-task.command.ts";
import type { CreateTaskPort } from "../../../../core/task/ports/in/create-task.port.ts";
import { EvalItemRefusedError } from "../../domain/errors/eval-item-refused.error.ts";
import {
  DEFAULT_JUDGE_TIMEOUT_MS,
  type EvalItem,
  JUDGE_NO_BUDGET,
  JUDGE_TARGET,
  JUDGE_TASK_FAILED,
  type JudgeGrade,
  judgeBudget,
  judgeInput,
  noRubric,
  parseVerdict,
  resultHash,
  reusedVerdict,
} from "../../domain/model/judge.ts";
import type { AwaitEvalTaskPort } from "../../ports/in/await-eval-task.port.ts";
import type { GetEvalItemPort } from "../../ports/in/get-eval-item.port.ts";
import type { JudgeItemPort } from "../../ports/in/judge-item.port.ts";
import type { JudgeTaskReader } from "../../ports/out/judge-task.reader.ts";
import type { JudgedItemReader } from "../../ports/out/judged-item.reader.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import { GetEvalItemQuery } from "../../queries/get-eval-item/get-eval-item.query.ts";
import { AwaitEvalTaskCommand } from "../await-eval-task/await-eval-task.command.ts";
import type { JudgeItemCommand } from "./judge-item.command.ts";

export class JudgeItemUseCase implements JudgeItemPort {
  constructor(
    private readonly rubrics: RubricRepository,
    private readonly findAgent: FindAgentPort,
    private readonly judgedItems: Pick<JudgedItemReader, "cachedVerdict">,
    private readonly getEvalItem: GetEvalItemPort,
    private readonly createTask: CreateTaskPort,
    private readonly awaitEvalTask: AwaitEvalTaskPort,
    private readonly judgeTasks: Pick<JudgeTaskReader, "openTask">,
  ) {}

  async execute(command: JudgeItemCommand): Promise<JudgeGrade> {
    const { taskId, dim, requestedBy } = command;
    const rubric = this.rubrics.find(command.rubric);
    if (!rubric) return noRubric(command.rubric, dim);
    const grader = `judge:${rubric.name}@${rubric.sha}`;
    const model =
      this.findAgent.execute(new FindAgentQuery(JUDGE_TARGET))?.model ??
      "unknown";
    const hash = resultHash(command.result);
    const keys = {
      dim,
      cached: false,
      costUsd: 0,
      created: false,
      grader,
      judgeModel: model,
      resultHash: hash,
    };
    const unknown = (reason: string) => ({
      ...keys,
      verdict: "unknown" as const,
      reason,
    });

    const reused = reusedVerdict(
      this.judgedItems.cachedVerdict(grader, taskId, model, hash),
    );
    if (reused) return { ...keys, cached: true, ...reused };

    const budgetUsd = judgeBudget(command.leftUsd);
    if (budgetUsd <= 0) return unknown(JUDGE_NO_BUDGET);
    // The judge gets the whole item in its input and answers in text (it has no tools).
    let item: EvalItem;
    try {
      item = this.getEvalItem.execute(
        new GetEvalItemQuery(`${taskId}:${rubric.name}`),
      );
    } catch (err) {
      if (!(err instanceof EvalItemRefusedError)) throw err;
      return unknown(`item: ${err.message}`);
    }
    const input = judgeInput(item);
    // A task already open on this very input is waited on, not made again.
    const open = this.judgeTasks.openTask(JUDGE_TARGET, input);
    let task = open;
    if (!task) {
      if (command.startNone) return unknown(JUDGE_NO_BUDGET);
      try {
        const { id } = await this.createTask.execute(
          new CreateTaskCommand(
            requestedBy,
            JUDGE_TARGET,
            input,
            undefined,
            budgetUsd,
          ),
        );
        task = { id, requestedBy };
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        return unknown(`${JUDGE_TASK_FAILED}: ${err.message}`);
      }
    }
    const snap = await this.awaitEvalTask.execute(
      new AwaitEvalTaskCommand(
        task.id,
        task.requestedBy,
        DEFAULT_JUDGE_TIMEOUT_MS,
      ),
    );
    const completed = snap.state === "completed";
    // A run that ends on its budget or an error records no cost, so it is
    // charged its whole budget: the caps must not be passed unseen.
    const spent = completed ? snap.costUsd : Math.max(snap.costUsd, budgetUsd);
    // The cost of a task that was already open is not this call's.
    const cost = { created: !open, costUsd: open ? 0 : spent };
    if (!completed) {
      return {
        ...unknown(`${JUDGE_TASK_FAILED} ${task.id} ${snap.state}`),
        ...cost,
      };
    }
    const parsed = parseVerdict(snap.result ?? "");
    return {
      ...keys,
      ...cost,
      verdict: parsed.verdict,
      reason: parsed.reasoning,
    };
  }
}
