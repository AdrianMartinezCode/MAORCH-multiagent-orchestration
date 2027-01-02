// How the use cases of a run's steps read the world and write a plan: in one
// transaction, with everything announced after the commit.
import { isEvalCaller } from "../../../../../core/shared/caller.ts";
import type { Clock } from "../../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../../core/shared/unit-of-work.ts";
import { RunConflictError } from "../../../domain/errors/run-conflict.error.ts";
import type { Attempt, AttemptKey } from "../../../domain/model/attempt.ts";
import type {
  Nestable,
  NestedSeen,
} from "../../../domain/model/engine-nested-step.ts";
import { runningOwnerStep } from "../../../domain/model/engine-owner-step.ts";
import type {
  Effect,
  EngineView,
  Nesting,
  OwnerWait,
  QuestionSeen,
  TaskSeen,
} from "../../../domain/model/engine-plan.ts";
import type { HandOut } from "../../../domain/model/engine-settle.ts";
import { endedFromAbove } from "../../../domain/model/engine-settle.ts";
import {
  asksOwner,
  runGoesOn,
  waitsForOwner,
  workGoesOn,
} from "../../../domain/model/engine-wait.ts";
import type { Graph } from "../../../domain/model/graph.ts";
import {
  knownShapes,
  type NestedShape,
  nestedVersions,
} from "../../../domain/model/run-nodes.ts";
import {
  firstLimit,
  runsBelow,
  runsHold,
  timeLimitOf,
  treeCostUsd,
  treeCount,
} from "../../../domain/model/run-tree.ts";
import type { ShapeVersionRef } from "../../../domain/model/shape.ts";
import { nestedRefs } from "../../../domain/model/shape-nesting.ts";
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
  | "attemptOfRun"
  | "open"
  | "graphs"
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
    private readonly ids: Pick<IdGenerator, "uuid">,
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
    const owner = this.ownerTasks.find(run.ownerTask);
    const wait = this.ownerWait(run, owner);
    return {
      run: this.inTree(run),
      workflow: this.nameOf(run),
      attempts,
      owner,
      tasks,
      wait,
      questions,
      nesting: this.nesting(run, attempts, wait.asked),
      now: this.clock.now(),
    };
  }

  private nameOf({ shape }: StoredRun): string {
    return this.shapes.get(shape.id, shape.version)?.name ?? shape.id;
  }

  private nesting(
    run: StoredRun,
    attempts: readonly Attempt[],
    asked: boolean,
  ): Nesting {
    const below = new Map<string, NestedSeen>();
    for (const { by, state } of attempts) {
      if (state === "ended" || by?.kind !== "run") continue;
      const child = this.runs.get(by.id);
      if (child) below.set(by.id, this.nestedSeen(child, asked));
    }
    const above = this.above(run);
    return { ...(above && { above }), shapes: this.nestables(run), below };
  }

  private nestedSeen(run: StoredRun, asked: boolean): NestedSeen {
    const { status, state, budgetUsd } = run;
    return {
      status,
      state,
      costUsd: treeCostUsd(
        run.id,
        (id) => this.runs.attempts(id),
        (id) => this.nodeTasks.state(id)?.costUsd,
      ),
      ...(budgetUsd !== undefined && { budgetUsd }),
      goesOn: this.goesOn(run.id, asked),
      waits: this.waits(run.id),
      unreminded: this.waits(run.id, true),
    };
  }

  private goesOn(runId: string, asked: boolean): boolean {
    const run = this.runs.get(runId);
    if (!run) return true;
    const attempts = this.runs.attempts(runId);
    return runGoesOn(
      run.status,
      attempts,
      this.stepStates(attempts),
      run.state.graph.nodes,
      asked,
      (id) => this.goesOn(id, asked),
    );
  }

  private waits(runId: string, unreminded = false): boolean {
    const run = this.runs.get(runId);
    if (run?.status !== "open") return false;
    const attempts = this.runs.attempts(runId);
    return waitsForOwner(
      attempts,
      this.stepStates(attempts),
      run.state.graph.nodes,
      (id) => this.waits(id, unreminded),
      unreminded,
    );
  }

  private stepStates(
    attempts: readonly Attempt[],
  ): ReadonlyMap<string, NodeTaskState> {
    const tasks = new Map<string, NodeTaskState>();
    for (const { by, state } of attempts) {
      if (state !== "running" || by?.kind !== "task") continue;
      const task = this.nodeTasks.state(by.id);
      if (task) tasks.set(by.id, task);
    }
    return tasks;
  }

  /** The run and those above it, itself first. */
  private chain(run: StoredRun): StoredRun[] {
    const chain = [run];
    for (
      let next: AttemptKey | undefined = run.parent;
      next;
      next = chain.at(-1)?.parent
    ) {
      const parent = this.runs.get(next.runId);
      if (!parent) break;
      chain.push(parent);
    }
    return chain;
  }

  /** The run, told what its tree used when it is not alone in one. */
  private inTree(run: StoredRun): StoredRun {
    const all = this.runs.ofOwnerTask(run.ownerTask);
    const top = this.chain(run).at(-1) ?? run;
    const below = runsBelow(all, top.id).flatMap(
      ({ id }) => this.runs.get(id) ?? [],
    );
    if (below.length === 0) return run;
    const tree = treeCount(run.id, [top, ...below]);
    return { ...run, state: { ...run.state, tree } };
  }

  /** What the runs above a nested one say about it. */
  private above(run: StoredRun): Nesting["above"] {
    if (!run.parent) return;
    const chain = this.chain(run);
    const deadline = firstLimit(chain.slice(1).map(timeLimitOf));
    const parent = chain[1];
    const top = chain.at(-1);
    const mine = this.runs.attemptOfRun(run.id);
    const step = this.runs.attemptOfRun(chain.at(-2)?.id ?? run.id);
    return {
      over: parent?.status !== "open" || !mine || mine.state === "ended",
      outer: {
        workflow: top ? this.nameOf(top) : "",
        run: top?.id ?? "",
        step: step?.node ?? "",
        ...(step?.item !== undefined && { item: step.item }),
      },
      ...(deadline && { deadline }),
    };
  }

  /** The shapes the nodes of the run nest, in the versions fixed for it. */
  private nestables(run: StoredRun): ReadonlyMap<string, Nestable> {
    const { graph } = run.state;
    if (nestedRefs(graph).length === 0) return new Map();
    const versions = this.runs.graphs(run.id).at(-1)?.shapes ?? {};
    return new Map(
      this.fixed(graph, versions, "").map(({ key, shape, nested }) => [
        key,
        {
          shape: { id: shape.id, version: shape.version },
          graph: shape.graph,
          known: knownShapes(nested),
          versions: Object.fromEntries(
            Object.entries(nestedVersions(nested)).map(([name, ref]) => [
              name.slice(key.length + 1),
              ref,
            ]),
          ),
        },
      ]),
    );
  }

  private fixed(
    graph: Graph,
    versions: Readonly<Record<string, ShapeVersionRef>>,
    prefix: string,
  ): readonly NestedShape[] {
    return nestedRefs(graph).flatMap((ref) => {
      const key = `${prefix}${ref}`;
      const found = versions[key];
      const shape = found && this.shapes.get(found.id, found.version);
      if (!shape) return [];
      const nested = this.fixed(shape.graph, versions, `${key}/`);
      return [{ key, ref, shape, nested }];
    });
  }

  private nest(
    { run }: EngineView,
    effect: Extract<Effect, { kind: "nest" }>,
  ): void {
    const { attempt, nestable, state, budgetUsd } = effect;
    const { runId, node, execution, item, try: tried } = attempt;
    const id = this.ids.uuid();
    const at = new Date(this.clock.now()).toISOString();
    const parent = {
      runId,
      node,
      execution,
      ...(item !== undefined && { item }),
      try: tried,
    };
    this.runs.open(
      {
        id,
        ownerAgent: run.ownerAgent,
        ownerTask: run.ownerTask,
        shape: nestable.shape,
        made: "used",
        parent,
        status: "open",
        ...(budgetUsd !== undefined && { budgetUsd }),
        counter: 0,
        startedAt: at,
        state,
      },
      {
        runId: id,
        revision: 0,
        graph: state.graph,
        parameters: state.parameters,
        shapes: nestable.versions,
        by: run.ownerAgent,
        why: "start",
        at,
      },
    );
    this.runs.changeAttempt({ ...attempt, by: { kind: "run", id } });
  }

  write(view: EngineView, plan: HandOut, announcements: Announce[]): void {
    for (const attempt of plan.changed) this.runs.changeAttempt(attempt);
    for (const attempt of plan.added) this.runs.addAttempt(attempt);
    if (plan.run && !this.runs.save(plan.run)) {
      throw new RunConflictError(`The run \`${view.run.id}\` changed.`);
    }
    for (const effect of plan.effects) {
      if (effect.kind === "nest") this.nest(view, effect);
      else if (effect.kind === "end-run") {
        const child = this.read(effect.runId);
        if (child) {
          this.write(child, endedFromAbove(child, effect.why), announcements);
        }
      } else announcements.push(this.send(view, effect));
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

  private send(
    view: EngineView,
    effect: Exclude<Effect, { kind: "nest" | "end-run" }>,
  ): Announce {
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
      return workGoesOn(attempts, tasks, nodes, asked, (below) =>
        this.goesOn(below, asked),
      );
    });
    const thread = this.ownerThreads.quiet(owner.thread, stepTasks);
    const asking = open.flatMap(({ id, attempts }) =>
      attempts
        .filter((a) => a.state === "running" && a.by?.kind === "question")
        .map((a) => ({ run: id, step: a.node })),
    );
    const otherQuestion = asking.find((a) => a.run !== run.id);
    const [otherStep] = open.flatMap(({ id, attempts }) => {
      if (id === run.id) return [];
      const nodes = this.runs.get(id)?.state.graph.nodes ?? [];
      const step = runningOwnerStep(attempts, nodes);
      return step ? [{ run: id, step: step.node }] : [];
    });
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
      ...(otherStep && { otherStep }),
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
