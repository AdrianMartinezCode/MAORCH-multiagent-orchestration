// `advance-run`: reads the world, lets the domain say what follows, and writes
// it. Each read, decision and write is one transaction, so nothing changes in
// between; only the gate is asked outside, and the step after it reads again.
// Nothing is announced before its commit (w4-engine.md, "advance-run").
import type { Clock } from "../../../../core/shared/clock.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { RunConflictError } from "../../domain/errors/run-conflict.error.ts";
import type { AttemptKey } from "../../domain/model/attempt.ts";
import {
  agentOf,
  briefOf,
  isAgentStep,
} from "../../domain/model/engine-agent-step.ts";
import type {
  Effect,
  EngineView,
  TaskSeen,
} from "../../domain/model/engine-plan.ts";
import {
  type HandOut,
  handOut,
  settle,
  toHandOut,
} from "../../domain/model/engine-settle.ts";
import { runsHold } from "../../domain/model/run-tree.ts";
import type { AdvanceRunPort } from "../../ports/in/advance-run.port.ts";
import type {
  Announce,
  NodeTaskAsk,
  NodeTaskGateway,
} from "../../ports/out/node-task.gateway.ts";
import type { OwnerTaskReader } from "../../ports/out/owner-task.reader.ts";
import type { OwnerThreadGateway } from "../../ports/out/owner-thread.gateway.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { AdvanceRunCommand } from "./advance-run.command.ts";

/** Who the core is told canceled a task of the engine's. */
const ENGINE = "server";

export class AdvanceRunUseCase implements AdvanceRunPort {
  constructor(
    private readonly runs: Pick<
      RunRepository,
      | "get"
      | "save"
      | "attempts"
      | "addAttempt"
      | "changeAttempt"
      | "ofOwnerTask"
    >,
    private readonly shapes: Pick<ShapeRepository, "get">,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly nodeTasks: NodeTaskGateway,
    private readonly ownerThreads: OwnerThreadGateway,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  async execute({ runId, giveUp }: AdvanceRunCommand): Promise<void> {
    this.write(runId, (view) => settle(view, giveUp));
    const waiting = this.runs
      .attempts(runId)
      .filter((a) => a.state === "waiting");
    for (const attempt of waiting) await this.give(runId, attempt);
  }

  private async give(runId: string, key: AttemptKey): Promise<void> {
    const ask = this.unitOfWork.run(() => this.askFor(runId, key));
    if (!ask) return;
    const gate = await this.nodeTasks.check(ask);
    this.write(runId, (view) => handOut(view, key, gate));
  }

  private askFor(runId: string, key: AttemptKey): NodeTaskAsk | undefined {
    const view = this.read(runId);
    if (!view) return;
    const attempt = toHandOut(view, key);
    const node = view.run.state.graph.nodes.find((n) => n.id === key.node);
    if (!attempt || !node || !isAgentStep(node)) return;
    return {
      owner: view.run.ownerAgent,
      ownerTask: view.run.ownerTask,
      to: agentOf(view, node),
      input: briefOf(view, node, attempt),
    };
  }

  private write(runId: string, decide: (view: EngineView) => HandOut): void {
    const announcements: Announce[] = [];
    this.unitOfWork.run(() => {
      const view = this.read(runId);
      if (!view) return;
      const plan = decide(view);
      for (const attempt of plan.changed) this.runs.changeAttempt(attempt);
      for (const attempt of plan.added) this.runs.addAttempt(attempt);
      if (plan.run && !this.runs.save(plan.run)) {
        throw new RunConflictError(`The run \`${runId}\` changed.`);
      }
      for (const effect of plan.effects) {
        announcements.push(this.send(view, effect));
      }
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
    });
    for (const announce of announcements) announce();
  }

  private send(view: EngineView, effect: Effect): Announce {
    const { ownerTask } = view.run;
    switch (effect.kind) {
      case "tell":
        return view.owner
          ? this.ownerThreads.send(
              view.owner.thread,
              view.owner.agent,
              effect.body,
            )
          : () => {};
      case "remind":
        return this.ownerThreads.send(effect.thread, effect.agent, effect.body);
      case "cancel":
        return this.nodeTasks.cancel(effect.taskId, ENGINE, effect.reason);
      case "taint-owner":
        return this.nodeTasks.taint(ownerTask);
    }
  }

  private read(runId: string): EngineView | undefined {
    const run = this.runs.get(runId);
    if (run?.status !== "open") return;
    const attempts = this.runs.attempts(runId);
    const tasks = new Map<string, TaskSeen>();
    for (const { by, state } of attempts) {
      if (state === "ended" || by?.kind !== "task") continue;
      const seen = this.seen(by.id);
      if (seen) tasks.set(by.id, seen);
    }
    const shape = this.shapes.get(run.shape.id, run.shape.version);
    return {
      run,
      workflow: shape?.name ?? run.shape.id,
      attempts,
      owner: this.ownerTasks.find(run.ownerTask),
      tasks,
      now: this.clock.now(),
    };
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
