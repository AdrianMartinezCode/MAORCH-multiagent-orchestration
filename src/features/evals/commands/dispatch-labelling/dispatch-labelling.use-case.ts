// One round of the labelling dispatcher (L2): it retries the labelling tasks
// that ended without an answer and, while the switch is on, makes a labeller
// task and its job for the oldest queued items, within `maxRunning` and
// `dailyUsd`.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import { AnnounceEndedThreadsCommand } from "../../../../core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../../core/message/ports/in/announce-ended-threads.port.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ApplyTaskChangesCommand } from "../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import type { FindTaskChainPort } from "../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { NoLabellerError } from "../../domain/errors/no-labeller.error.ts";
import { LABELLER_AGENT } from "../../domain/model/eval-item.ts";
import {
  affordable,
  committedUsd,
  jobsOf,
  LABEL_CALLER,
  labelBudget,
  nextAttempt,
  nextStep,
  workingJobs,
} from "../../domain/model/label-job.ts";
import { dispatchable } from "../../domain/model/labelling-item.ts";
import { startOfDay } from "../../domain/model/utc-day.ts";
import type { DispatchLabellingPort } from "../../ports/in/dispatch-labelling.port.ts";
import type { ListLabellingItemsPort } from "../../ports/in/list-labelling-items.port.ts";
import type { StartLabellingTaskPort } from "../../ports/in/start-labelling-task.port.ts";
import type { LabelRepository } from "../../ports/out/label.repository.ts";
import type { LabelJobRepository } from "../../ports/out/label-job.repository.ts";
import type { RubricRepository } from "../../ports/out/rubric.repository.ts";
import { ListLabellingItemsQuery } from "../../queries/list-labelling-items/list-labelling-items.query.ts";
import { StartLabellingTaskCommand } from "../start-labelling-task/start-labelling-task.command.ts";
import type { DispatchLabellingCommand } from "./dispatch-labelling.command.ts";

export class DispatchLabellingUseCase implements DispatchLabellingPort {
  constructor(
    private readonly labelJobs: Pick<
      LabelJobRepository,
      "settings" | "list" | "update" | "spend"
    >,
    private readonly labels: Pick<LabelRepository, "list">,
    private readonly rubrics: RubricRepository,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly findAgent: FindAgentPort,
    private readonly startLabellingTask: StartLabellingTaskPort,
    private readonly listLabellingItems: ListLabellingItemsPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute({ now }: DispatchLabellingCommand): void {
    const { enabled, maxRunning, dailyUsd, taskUsd } =
      this.labelJobs.settings();
    const fits = (agent: string): boolean => {
      const spec = this.findAgent.execute(new FindAgentQuery(agent));
      return affordable(
        this.committed(now, taskUsd),
        labelBudget(spec?.maxBudgetUsd, taskUsd),
        dailyUsd,
      );
    };
    // Retries go on with the switch off: they finish what was started.
    this.retry(now, taskUsd, fits);
    if (!enabled) return;

    let running = workingJobs(this.labelJobs.list()).length;
    const { items } = this.listLabellingItems.execute(
      new ListLabellingItemsQuery({ limit: "all" }),
    );
    for (const item of dispatchable(items)) {
      if (running >= maxRunning || !fits(LABELLER_AGENT)) return;
      const jobs = jobsOf(this.labelJobs.list(), item);
      // A job at an older version may still run: one task per item at a time.
      if (workingJobs(jobs).length > 0) continue;
      this.startLabellingTask.execute(
        new StartLabellingTaskCommand(
          item.taskId,
          item.rubric,
          LABELLER_AGENT,
          LABEL_CALLER,
          taskUsd,
          {
            rubricSha: item.rubricSha,
            attempt: nextAttempt(jobs, item.rubricSha),
          },
        ),
      );
      running++;
    }
  }

  private retry(
    now: number,
    taskUsd: number,
    fits: (agent: string) => boolean,
  ): void {
    for (const job of workingJobs(this.labelJobs.list())) {
      if (this.task(job.labelTaskId)?.state === "input-required") {
        this.cancelAsking(job.labelTaskId);
      }
      const task = this.task(job.labelTaskId);
      const next = nextStep({
        jobs: this.labelJobs.list(),
        job,
        task: task && {
          final: Task.isFinal(task.state),
          ...(task.error !== undefined && { error: task.error }),
        },
        labelledBy:
          this.labels.list(job.rubric).find((l) => l.taskId === job.taskId)
            ?.by ?? null,
        rubricSha: this.rubrics.find(job.rubric)?.sha ?? null,
      });
      if (next.step === "wait") continue;
      if (next.step === "fail") {
        this.labelJobs.update(job.id, {
          state: "failed",
          error: next.error,
          endedAt: new Date(now).toISOString(),
        });
        continue;
      }
      const agent = task?.agent ?? LABELLER_AGENT;
      // Over the cap, the job stays as it is and a later round retries it.
      if (!fits(agent)) continue;
      try {
        this.startLabellingTask.execute(
          new StartLabellingTaskCommand(
            job.taskId,
            job.rubric,
            agent,
            LABEL_CALLER,
            taskUsd,
            {
              rubricSha: job.rubricSha,
              attempt: job.attempt + 1,
              retries: job.id,
            },
          ),
        );
      } catch (e) {
        // A labeller that no longer loads: the job waits for a later round.
        if (!(e instanceof NoLabellerError)) throw e;
      }
    }
  }

  private task(id: string): Task | null {
    return this.findTaskChain.execute(new FindTaskChainQuery(id))[0] ?? null;
  }

  private committed(now: number, taskUsd: number): number {
    const since = startOfDay(now);
    const spent = this.labelJobs.spend(since);
    const tasks = this.labelJobs.list().flatMap((job) => {
      const task = this.task(job.labelTaskId);
      if (!task) return [];
      const { createdAt, costUsd, budgetUsd, state } = task;
      return [
        {
          final: Task.isFinal(state),
          createdAt,
          costUsd,
          ...(budgetUsd !== undefined && { budgetUsd }),
        },
      ];
    });
    return committedUsd(spent, tasks, since, taskUsd);
  }

  /**
   * Ends a labelling task that asked a question: nobody can answer it, and while
   * it waits it holds a place under `maxRunning` and its budget.
   */
  private cancelAsking(taskId: string): void {
    const { cancelled } = this.unitOfWork.run(() =>
      this.applyTaskChanges.execute(
        new ApplyTaskChangesCommand([
          {
            op: "cancel",
            taskId,
            by: LABEL_CALLER,
            reason: "the labelling task asked a question",
          },
        ]),
      ),
    );
    this.announceEndedThreads.execute(
      new AnnounceEndedThreadsCommand(cancelled),
    );
  }
}
