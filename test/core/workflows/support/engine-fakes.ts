// In-memory fakes of the engine's ports, and `runWorld()` for its use cases.

import { CoreRunContextReader } from "../../../../src/features/workflows/adapters/out/core/core-run-context.reader.ts";
import { CoreRunStepGateway } from "../../../../src/features/workflows/adapters/out/core/core-run-step.gateway.ts";
import { DraftShapeRepository } from "../../../../src/features/workflows/adapters/out/draft/draft-shape.repository.ts";
import { AdvanceOpenRunsUseCase } from "../../../../src/features/workflows/commands/advance-open-runs/advance-open-runs.use-case.ts";
import { AdvanceRunUseCase } from "../../../../src/features/workflows/commands/advance-run/advance-run.use-case.ts";
import { CancelRunUseCase } from "../../../../src/features/workflows/commands/cancel-run/cancel-run.use-case.ts";
import { DecideNodeUseCase } from "../../../../src/features/workflows/commands/decide-node/decide-node.use-case.ts";
import { DefineShapeCommand } from "../../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { DefineShapeUseCase } from "../../../../src/features/workflows/commands/define-shape/define-shape.use-case.ts";
import { ExpireShapesUseCase } from "../../../../src/features/workflows/commands/expire-shapes/expire-shapes.use-case.ts";
import { FinishNodeUseCase } from "../../../../src/features/workflows/commands/finish-node/finish-node.use-case.ts";
import { ReviseRunUseCase } from "../../../../src/features/workflows/commands/revise-run/revise-run.use-case.ts";
import { StartRunUseCase } from "../../../../src/features/workflows/commands/start-run/start-run.use-case.ts";
import type { AgentPowerReader } from "../../../../src/features/workflows/ports/out/agent-power.reader.ts";
import type { NewOwnerTaskGateway } from "../../../../src/features/workflows/ports/out/new-owner-task.gateway.ts";
import type {
  NewNodeTask,
  NodeTaskAsk,
  NodeTaskCheck,
  NodeTaskGateway,
  NodeTaskState,
} from "../../../../src/features/workflows/ports/out/node-task.gateway.ts";
import type {
  OwnerTask,
  OwnerTaskReader,
} from "../../../../src/features/workflows/ports/out/owner-task.reader.ts";
import type {
  OwnerThreadGateway,
  OwnerThreadState,
} from "../../../../src/features/workflows/ports/out/owner-thread.gateway.ts";
import type { ShapePartsReader } from "../../../../src/features/workflows/ports/out/shape-parts.reader.ts";
import { CheckShapeUseCase } from "../../../../src/features/workflows/queries/check-shape/check-shape.use-case.ts";
import { GetRunUseCase } from "../../../../src/features/workflows/queries/get-run/get-run.use-case.ts";
import { ListRunsUseCase } from "../../../../src/features/workflows/queries/list-runs/list-runs.use-case.ts";
import { ImmediateUnitOfWork } from "../../fakes/immediate-unit-of-work.ts";
import { InMemoryRunRepository } from "../../fakes/in-memory-run.repository.ts";
import { InMemoryShapeRepository } from "../../fakes/in-memory-shape.repository.ts";
import { FakeStepQuestions } from "./question-fakes.ts";
import { by, json } from "./shape-use-cases.ts";

export class InMemoryOwnerTasks implements OwnerTaskReader {
  readonly tasks = new Map<string, OwnerTask>();

  /** Stores the task `t1` of `builder`, changed by `extra`. */
  put(
    extra: { [K in keyof OwnerTask]?: OwnerTask[K] | undefined } = {},
  ): OwnerTask {
    const task = {
      id: "t1",
      agent: "builder",
      state: "working",
      thread: "th1",
      topTask: "t1",
      requesters: ["human"],
      chain: [],
      leftUsd: 5,
      humanBudget: false,
      tainted: false,
      turns: 0,
      ...extra,
    } as OwnerTask;
    this.tasks.set(task.id, task);
    return task;
  }

  find(taskId: string): OwnerTask | null {
    return this.tasks.get(taskId) ?? null;
  }
}

const FINAL = new Set(["completed", "failed", "canceled", "rejected"]);

export class FakeNodeTasks implements NodeTaskGateway {
  /** The answer to a check, by `to`; `allow` for the others. */
  readonly answers = new Map<string, NodeTaskCheck>();
  readonly states = new Map<string, NodeTaskState>();
  readonly asked: NodeTaskAsk[] = [];
  readonly created: NewNodeTask[] = [];
  readonly canceled: { taskId: string; by: string; reason: string }[] = [];
  readonly tainted: string[] = [];
  /** The announcements that ran. */
  readonly announced: string[] = [];

  async check(ask: NodeTaskAsk): Promise<NodeTaskCheck> {
    this.asked.push(ask);
    return this.answers.get(ask.to) ?? { decision: "allow", draft: ask };
  }

  create(task: NewNodeTask) {
    this.created.push(task);
    const taskId = `task-${this.created.length}`;
    const draft = task.draft as NodeTaskAsk;
    this.states.set(taskId, {
      state: "working",
      agent: draft.to,
      thread: `task:${taskId}`,
      costUsd: 0,
      tainted: task.tainted,
      ...(task.budgetUsd === undefined ? {} : { budgetUsd: task.budgetUsd }),
    });
    return { taskId, announce: () => this.announce(`create ${taskId}`) };
  }

  cancel(taskId: string, by: string, reason: string) {
    this.canceled.push({ taskId, by, reason });
    const state = this.states.get(taskId);
    if (state && !FINAL.has(state.state)) {
      this.states.set(taskId, { ...state, state: "canceled" });
    }
    return () => this.announce(`cancel ${taskId}`);
  }

  taint(taskId: string) {
    this.tainted.push(taskId);
    return () => this.announce(`taint ${taskId}`);
  }

  state(taskId: string): NodeTaskState | null {
    return this.states.get(taskId) ?? null;
  }

  /** What the task's agent did, as the test says. */
  set(taskId: string, extra: Partial<NodeTaskState>): void {
    const state = this.states.get(taskId);
    if (!state) throw new Error(`no task ${taskId}`);
    this.states.set(taskId, { ...state, ...extra });
  }

  private announce(what: string): void {
    this.announced.push(what);
  }
}

export class FakeOwnerThreads implements OwnerThreadGateway {
  readonly sent: { thread: string; to: string; body: string }[] = [];
  readonly announced: string[] = [];
  /** By thread; a task's thread is busy and any other quiet unless set. */
  readonly states = new Map<string, OwnerThreadState>();
  /** By `<thread> <agent>`. */
  readonly words = new Map<string, string>();

  send(thread: string, to: string, body: string) {
    return this.post(thread, to, body).announce;
  }

  post(thread: string, to: string, body: string) {
    this.sent.push({ thread, to, body });
    return {
      messageId: `message-${this.sent.length}`,
      announce: () => {
        this.announced.push(thread);
      },
    };
  }

  quiet(thread: string): OwnerThreadState {
    return (
      this.states.get(thread) ?? {
        quiet: !thread.startsWith("task:"),
        openSubtasks: false,
      }
    );
  }

  lastWords(thread: string, agent: string): string {
    return this.words.get(`${thread} ${agent}`) ?? "";
  }
}

export function runWorld(newTasks?: NewOwnerTaskGateway) {
  const shapes = new InMemoryShapeRepository();
  const runs = new InMemoryRunRepository();
  const ownerTasks = new InMemoryOwnerTasks();
  const nodeTasks = new FakeNodeTasks();
  const ownerThreads = new FakeOwnerThreads();
  /** The agents that have special powers. */
  const special = new Set<string>();
  const powers: AgentPowerReader = {
    hasSpecialPowers: (agent) => special.has(agent),
    hasNoTools: () => false,
  };
  /** The agents a shape may name; take one out to make it gone. */
  const agents = new Set(["builder", "reviewer", "writer"]);
  const parts: ShapePartsReader = {
    usableBy: () => ({ agents: [...agents], teams: ["team:dev"] }),
  };
  let made = 0;
  const ids = { uuid: () => `id-${++made}` };
  const time = { at: Date.parse("2027-01-01T00:00:00.000Z") };
  const clock = {
    now: () => time.at,
    pass: (minutes: number) => {
      time.at += minutes * 60_000;
    },
  };
  const unitOfWork = new ImmediateUnitOfWork();
  const check = new CheckShapeUseCase(shapes, parts);
  const define = new DefineShapeUseCase(
    shapes,
    json,
    check,
    unitOfWork,
    ids,
    clock,
  );
  const draft = new DefineShapeUseCase(
    new DraftShapeRepository(shapes),
    json,
    check,
    unitOfWork,
    ids,
    clock,
  );
  const questions = new FakeStepQuestions(ownerTasks);
  const steps = new CoreRunStepGateway(
    runs,
    shapes,
    ownerTasks,
    nodeTasks,
    ownerThreads,
    unitOfWork,
    clock,
    questions,
    ids,
  );
  const advance = new AdvanceRunUseCase(steps, runs, nodeTasks);
  const expire = new ExpireShapesUseCase(shapes, unitOfWork, ownerTasks, runs);
  const context = new CoreRunContextReader(shapes, nodeTasks, questions);
  /** The lines the timer logged. */
  const logged: string[] = [];
  ownerTasks.put();
  return {
    shapes,
    runs,
    ownerTasks,
    nodeTasks,
    ownerThreads,
    special,
    agents,
    clock,
    logged,
    /** Stores an ephemeral shape of the tree of `t1`, made by `agent`. */
    shape: (content: unknown, agent = "builder") =>
      define.execute(
        new DefineShapeCommand(
          by({ kind: "agent", agent, topTask: "t1", project: "p1" }),
          content,
        ),
      ),
    start: new StartRunUseCase(
      runs,
      steps,
      shapes,
      json,
      draft,
      check,
      ownerTasks,
      nodeTasks,
      powers,
      unitOfWork,
      ids,
      clock,
      10,
      newTasks,
    ),
    cancel: new CancelRunUseCase(
      runs,
      ownerTasks,
      nodeTasks,
      ownerThreads,
      unitOfWork,
      clock,
      questions,
    ),
    questions,
    ids,
    listRuns: new ListRunsUseCase(runs, ownerTasks, context),
    getRun: new GetRunUseCase(runs, ownerTasks, context, json),
    finishNode: new FinishNodeUseCase(steps, runs, nodeTasks),
    decide: new DecideNodeUseCase(steps, runs, json),
    advance,
    expire,
    revise: new ReviseRunUseCase(
      steps,
      runs,
      shapes,
      parts,
      json,
      draft,
      ownerTasks,
      nodeTasks,
      powers,
      clock,
      10,
    ),
    advanceOpen: new AdvanceOpenRunsUseCase(
      runs,
      advance,
      (line) => {
        logged.push(line);
      },
      expire,
    ),
  };
}
