// How the use cases of a run's steps read the world and write a plan: in one
// transaction, with everything announced after the commit.
import { isEvalCaller } from "../../../../../core/shared/caller.ts";
import type { Clock } from "../../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../../core/shared/unit-of-work.ts";
import { RunConflictError } from "../../../domain/errors/run-conflict.error.ts";
import type {
  Effect,
  EngineView,
  OwnerWait,
  QuestionSeen,
  TaskSeen,
} from "../../../domain/model/engine-plan.ts";
import type { HandOut } from "../../../domain/model/engine-settle.ts";
import { asksOwner, workGoesOn } from "../../../domain/model/engine-wait.ts";
import { runsHold } from "../../../domain/model/run-tree.ts";
import type { StoredRun } from "../../../domain/model/stored-run.ts";
import type {
  Announce,
  NodeTaskGateway,
  NodeTaskState,
} from "../../../ports/out/node-task.gateway.ts";
import type {
  OwnerTask,
  OwnerTaskReader,
} from "../../../ports/out/owner-task.reader.ts";
import type { OwnerThreadGateway } from "../../../ports/out/owner-thread.gateway.ts";
import type { RunRepository } from "../../../ports/out/run.repository.ts";
import type { RunStepGateway } from "../../../ports/out/run-step.gateway.ts";
import type { ShapeRepository } from "../../../ports/out/shape.repository.ts";
import type { StepQuestionGateway } from "../../../ports/out/step-question.gateway.ts";

/** Who the core is told canceled a task of the engine's. */
const ENGINE = "server";

type Runs = Pick<
  RunRepository,
  | "get"
  | "save"
  | "attempts"
  | "addAttempt"
  | "changeAttempt"
  | "ofOwnerTask"
  | "attemptOfTask"
>;

export class CoreRunStepGateway implements RunStepGateway {
  constructor(
    private readonly runs: Runs,
    private readonly shapes: Pick<ShapeRepository, "get">,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly nodeTasks: NodeTaskGateway,
    private readonly ownerThreads: OwnerThreadGateway,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
    private readonly questions: StepQuestionGateway,
  ) {}

  /** Runs `work` in one transaction, and announces what it wrote after it. */
  transact<T>(work: (announcements: Announce[]) => T): T {
    const announcements: Announce[] = [];
    const result = this.unitOfWork.run(() => work(announcements));
    for (const announce of announcements) announce();
    return result;
  }

  /** What there is of an open run. */
  read(runId: string): EngineView | undefined {
    const run = this.runs.get(runId);
    if (run?.status !== "open") return;
    const attempts = this.runs.attempts(runId);
    const tasks = new Map<string, TaskSeen>();
    const questions = new Map<string, QuestionSeen>();
    for (const { by, state } of attempts) {
      if (state === "ended" || !by) continue;
      if (by.kind === "question" && state === "running") {
        questions.set(by.id, this.questions.read(run.ownerTask, by.id));
      }
      if (by.kind !== "task") continue;
      const seen = this.seen(by.id);
      if (seen) tasks.set(by.id, seen);
    }
    const shape = this.shapes.get(run.shape.id, run.shape.version);
    const owner = this.ownerTasks.find(run.ownerTask);
    return {
      run,
      workflow: shape?.name ?? run.shape.id,
      attempts,
      owner,
      tasks,
      wait: this.ownerWait(run, owner),
      questions,
      now: this.clock.now(),
    };
  }

  write(view: EngineView, plan: HandOut, announcements: Announce[]): void {
    for (const attempt of plan.changed) this.runs.changeAttempt(attempt);
    for (const attempt of plan.added) this.runs.addAttempt(attempt);
    if (plan.run && !this.runs.save(plan.run)) {
      throw new RunConflictError(`The run \`${view.run.id}\` changed.`);
    }
    for (const effect of plan.effects) {
      announcements.push(this.send(view, effect));
    }
    if (plan.acted) this.remindAnew(view.run);
    if (!plan.create) return;
    const { attempt, ...task } = plan.create;
    const { taskId, announce } = this.nodeTasks.create(task);
    const { reason: _, ...rest } = attempt;
    this.runs.changeAttempt({
      ...rest,
      state: "running",
      by: { kind: "task", id: taskId },
      startedAt: new Date(view.now).toISOString(),
    });
    announcements.push(announce);
  }

  /** The other runs of the owner's task give it one more round too. */
  private remindAnew({ id, ownerTask }: StoredRun): void {
    for (const other of this.runs.ofOwnerTask(ownerTask)) {
      if (other.id === id || other.status !== "open") continue;
      for (const attempt of this.runs.attempts(other.id)) {
        if (!attempt.ownerReminded) continue;
        const { ownerReminded: _, ...rest } = attempt;
        this.runs.changeAttempt(rest);
      }
    }
  }

  private send(view: EngineView, effect: Effect): Announce {
    const { owner } = view;
    switch (effect.kind) {
      case "tell":
        return owner
          ? this.ownerThreads.send(owner.thread, owner.agent, effect.body)
          : () => {};
      case "step": {
        if (!owner) return () => {};
        const { announce, messageId } = this.ownerThreads.post(
          owner.thread,
          owner.agent,
          effect.body,
        );
        if (messageId !== undefined) {
          const by = { kind: "message", id: messageId } as const;
          this.runs.changeAttempt({ ...effect.attempt, by });
        }
        return announce;
      }
      case "remind":
        return this.ownerThreads.send(effect.thread, effect.agent, effect.body);
      case "cancel":
        return this.nodeTasks.cancel(effect.taskId, ENGINE, effect.reason);
      case "taint-owner":
        return this.nodeTasks.taint(view.run.ownerTask);
      case "ask": {
        if (!owner) return () => {};
        const { id, announce } = this.questions.ask({
          to: effect.to,
          owner: {
            task: view.run.ownerTask,
            agent: owner.agent,
            thread: owner.thread,
          },
          question: effect.question,
        });
        const by = { kind: "question", id } as const;
        this.runs.changeAttempt({ ...effect.attempt, by });
        return announce;
      }
      case "withdraw":
        return this.questions.withdraw(view.run.ownerTask, effect.id);
    }
  }

  /**
   * Whether the owner is due to act: the tasks of the steps of its runs are
   * not subtasks it waits for, and what the other runs do is told apart.
   */
  private ownerWait(run: StoredRun, owner: OwnerTask | null): OwnerWait {
    const idle = { quiet: false, othersWork: false, asked: false };
    if (!owner) return { ...idle, askCaller: false };
    const stepTasks: string[] = [];
    const tasks = new Map<string, NodeTaskState>();
    const open = this.runs
      .ofOwnerTask(run.ownerTask)
      .filter((r) => r.status === "open")
      .map(({ id }) => ({ id, attempts: this.runs.attempts(id) }));
    for (const { by, state } of open.flatMap((r) => r.attempts)) {
      if (by?.kind !== "task") continue;
      stepTasks.push(by.id);
      if (state !== "running") continue;
      const task = this.nodeTasks.state(by.id);
      if (task) tasks.set(by.id, task);
    }
    const asked = [...tasks.values()].some(asksOwner);
    const othersWork = open.some(({ id, attempts }) => {
      if (id === run.id) return false;
      const nodes = this.runs.get(id)?.state.graph.nodes ?? [];
      return workGoesOn(attempts, tasks, nodes, asked);
    });
    const thread = this.ownerThreads.quiet(owner.thread, stepTasks);
    const asking = open.flatMap(({ id, attempts }) =>
      attempts
        .filter((a) => a.state === "running" && a.by?.kind === "question")
        .map((a) => ({ run: id, step: a.node })),
    );
    const otherQuestion = asking.find((a) => a.run !== run.id);
    const ownAsk =
      thread.waitsOnHuman === true || owner.state === "input-required";
    const quiet =
      thread.quiet &&
      !thread.openSubtasks &&
      !ownAsk &&
      asking.length === 0 &&
      this.nodeTasks.state(owner.id)?.heldElsewhere !== true;
    return {
      quiet,
      othersWork,
      asked,
      askCaller: this.askCaller(owner),
      ...(otherQuestion && { otherQuestion }),
      ...(ownAsk && { ownAsk }),
    };
  }

  /**
   * Whether the caller of the owner's task could answer: an agent or an outside
   * session that gets its notices, or the engine of an outer run, which tells
   * its owner of a step that waits for input.
   */
  private askCaller({ id, requesters, notifiesCaller }: OwnerTask): boolean {
    const [caller = "human"] = requesters;
    if (caller === "human" || isEvalCaller(caller)) return false;
    return (
      notifiesCaller !== false ||
      this.runs.attemptOfTask(id)?.state === "running"
    );
  }

  private seen(taskId: string): TaskSeen | undefined {
    const task = this.nodeTasks.state(taskId);
    if (!task) return;
    const thread = this.ownerThreads.quiet(task.thread);
    const idle = thread.quiet && !thread.openSubtasks;
    return {
      ...task,
      ...thread,
      ownRuns: runsHold(this.runs.ofOwnerTask(taskId)) !== undefined,
      lastWords: idle
        ? this.ownerThreads.lastWords(task.thread, task.agent)
        : "",
    };
  }
}
