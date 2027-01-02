// `start-run`: checks everything a run needs and stores it with its first graph,
// or answers every problem at once, or that it needs an approval
// (docs/plan/workflow-graphs/w4-engine.md, "Use cases").
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import { ShapeRefusedError } from "../../domain/errors/shape-refused.error.ts";
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import { settle } from "../../domain/model/engine-settle.ts";
import { GRAPH_CAPS, type Graph } from "../../domain/model/graph.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import {
  RUN_APPROVAL_LIMIT_USD,
  smallestLimit,
  togetherUsd,
} from "../../domain/model/run-money.ts";
import {
  agentTargets,
  chooseAgents,
  everyNested,
  knownShapes,
  type NestedShape,
  nestedShapes,
  nestedVersions,
} from "../../domain/model/run-nodes.ts";
import {
  askedOf,
  NOTHING_YET,
  openedTaskInput,
} from "../../domain/model/run-opening.ts";
import type {
  RunRequester,
  StartAnswer,
} from "../../domain/model/run-request.ts";
import { startRun } from "../../domain/model/run-start.ts";
import { openTopRuns, runsBelow } from "../../domain/model/run-tree.ts";
import { startValues } from "../../domain/model/run-values.ts";
import type { Shape, ShapeVersionRef } from "../../domain/model/shape.ts";
import {
  approvalReason,
  type ShapeActor,
  seeProblem,
  startProblem,
} from "../../domain/model/shape-access.ts";
import { findForActor } from "../../domain/model/shape-name.ts";
import type { RunMade, StoredRun } from "../../domain/model/stored-run.ts";
import type { CheckShapePort } from "../../ports/in/check-shape.port.ts";
import type { DefineShapePort } from "../../ports/in/define-shape.port.ts";
import type { StartRunPort } from "../../ports/in/start-run.port.ts";
import type { StartServerRunPort } from "../../ports/in/start-server-run.port.ts";
import type { AgentPowerReader } from "../../ports/out/agent-power.reader.ts";
import type { NewOwnerTaskGateway } from "../../ports/out/new-owner-task.gateway.ts";
import type { NodeTaskGateway } from "../../ports/out/node-task.gateway.ts";
import type {
  OwnerTask,
  OwnerTaskReader,
} from "../../ports/out/owner-task.reader.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { RunStepGateway } from "../../ports/out/run-step.gateway.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ShapeJsonGateway } from "../../ports/out/shape-json.gateway.ts";
import { CheckShapeQuery } from "../../queries/check-shape/check-shape.query.ts";
import { DefineShapeCommand } from "../define-shape/define-shape.command.ts";
import {
  ConversationStartRunCommand,
  ServerStartRunCommand,
  StartRunCommand,
} from "./start-run.command.ts";

/** The shape a run is to have, and what is wrong with it. */
type Source = {
  readonly made: RunMade;
  readonly madeFrom?: ShapeVersionRef;
  readonly problems: readonly GraphProblem[];
  /** Absent when it is not found, or refused. */
  readonly shape?: Shape;
  /** Absent when there is no graph to check further. */
  readonly graph?: Graph;
  readonly holder?: Pick<Shape, "scope" | "origin">;
};

type Checked = {
  readonly source: Source;
  readonly graph?: Graph;
  readonly values: StoredRun["state"]["parameters"];
  readonly nested: readonly NestedShape[];
  readonly agents: readonly string[];
  readonly problems: readonly GraphProblem[];
  /** The repo the start named, resolved to its top. */
  readonly workspace?: string;
};

const refused = (problems: readonly GraphProblem[]): StartAnswer => ({
  kind: "refused",
  problems,
});

type Opening = NonNullable<
  Extract<StartAnswer, { kind: "started" }>["opening"]
>;

const ADVICE =
  "A run belongs to an agent in a task; create a task and start it from there.";

function ownerProblem(
  by: RunRequester,
  owner: OwnerTask | null,
): string | undefined {
  if (!owner) return `There is no task \`${by.task}\`. ${ADVICE}`;
  if (owner.agent !== by.agent) {
    return `The task \`${by.task}\` is not yours. ${ADVICE}`;
  }
  return Task.isFinal(owner.state)
    ? `The task \`${by.task}\` is ${owner.state} and starts nothing any more. Hand the work to an agent with create_task and let it start the shape there.`
    : undefined;
}

/** The name that a run the server started records for its starter. */
const SERVER = "server";

/** Why the task is not one that the server has just made for its owner. */
function madeForItProblem(owner: OwnerTask): string | undefined {
  const made =
    owner.topTask === owner.id &&
    owner.turns === 0 &&
    owner.requesters.every((from) => from === "human");
  return made
    ? undefined
    : `The task \`${owner.id}\` is not one that the server made for \`${owner.agent}\`.`;
}

export class StartRunUseCase implements StartRunPort, StartServerRunPort {
  constructor(
    private readonly runs: Pick<
      RunRepository,
      "get" | "open" | "ofOwnerTask" | "attempts" | "changeAttempt"
    >,
    private readonly steps: RunStepGateway,
    private readonly shapes: Pick<ShapeRepository, "list" | "get" | "add">,
    private readonly json: ShapeJsonGateway,
    /** `define-shape` over a store that keeps nothing. */
    private readonly draft: DefineShapePort,
    private readonly check: CheckShapePort,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly nodeTasks: Pick<NodeTaskGateway, "check">,
    private readonly powers: AgentPowerReader,
    private readonly unitOfWork: UnitOfWork,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
    private readonly approvalLimitUsd: number = RUN_APPROVAL_LIMIT_USD,
    private readonly newTasks?: NewOwnerTaskGateway,
  ) {}

  execute(command: ServerStartRunCommand): StartAnswer;
  execute(
    command: StartRunCommand | ConversationStartRunCommand,
  ): Promise<StartAnswer>;
  execute(
    command:
      | StartRunCommand
      | ServerStartRunCommand
      | ConversationStartRunCommand,
  ): StartAnswer | Promise<StartAnswer> {
    if (command instanceof ServerStartRunCommand) {
      return this.unitOfWork.run(() => this.startOwn(command));
    }
    return command instanceof ConversationStartRunCommand
      ? this.startInNewTask(command)
      : this.startAsked(command);
  }

  /**
   * A start outside a task: every check of an agent's start, with the task that
   * is to be in the place of the owner's. The task, the run and the first
   * message are written together, and only for a run that starts.
   */
  private async startInNewTask(
    asking: ConversationStartRunCommand,
  ): Promise<StartAnswer> {
    const { trigger, by } = asking;
    const newTasks = this.newTasks;
    if (!newTasks) return refused([{ at: "task", problem: ADVICE }]);
    const found = askedOf(trigger, (id) => newTasks.message(id));
    if ("problem" in found) {
      return refused([{ at: "task", problem: found.problem }]);
    }
    const earlier = this.unitOfWork.run(() => this.openedBefore(asking));
    if (earlier) return earlier;

    const named = this.namedRepo(asking, newTasks);
    if ("problem" in named) {
      return refused([{ at: "workspace", problem: named.problem }]);
    }
    const { repo, project } = named;
    const { task, owner } = newTasks.toBe({
      agent: by.agent,
      thread: trigger.thread,
      cause: trigger.id,
      tainted: asking.tainted,
      ...(repo && { workspace: repo }),
    });
    const command = new StartRunCommand(
      { agent: by.agent, project, task: task.id },
      asking.source,
      asking.parameters,
      asking.budgetUsd,
      asking.agents,
      asking.approved,
      asking.dryRun,
    );
    const actor: ShapeActor = {
      kind: "agent",
      agent: by.agent,
      topTask: task.id,
      project,
    };
    const lost = repo && this.leftBehind(asking, actor, repo);
    if (lost) return refused([{ at: "shape", problem: lost }]);
    const checked = this.checked(command, actor, owner);
    const gate = await this.gateProblems(checked, owner, task);
    let announce = () => {};
    const answer = this.unitOfWork.run((): StartAnswer => {
      // The gate took a while: the message may have opened its task since.
      const since = this.openedBefore(asking);
      if (since) return since;
      const stored = this.store(
        command,
        actor,
        {
          ...checked,
          problems: [...checked.problems, ...gate],
          ...(repo && { workspace: repo }),
        },
        undefined,
        owner,
      );
      if (stored.kind !== "started") return stored;
      const { run } = stored;
      const title = checked.source.shape?.title ?? run.shape.id;
      const input = openedTaskInput(found.asked, run.id, title);
      announce = newTasks.create(task, input, () => {
        // After the task is stored: the first pass of the engine reads it.
        const step = this.firstStep(run.id)?.opening;
        return {
          body: `${input}\n\n${step?.body ?? NOTHING_YET}`,
          sent: (id) => step?.delivered(id),
        };
      });
      return { ...stored, task: task.id, ...(repo && { workspace: repo }) };
    });
    announce();
    return answer;
  }

  /**
   * The repo of the task to open and the project of the run: those of the
   * conversation when the start names no repo.
   */
  private namedRepo(
    { by, workspace }: ConversationStartRunCommand,
    newTasks: NewOwnerTaskGateway,
  ):
    | { readonly repo?: string; readonly project: string | null }
    | { readonly problem: string } {
    if (!workspace) return { project: by.project };
    const found = newTasks.repo(by.agent, workspace.folder);
    if ("problem" in found) return found;
    const { repo } = found;
    if (!newTasks.mayWorkIn(by.agent, repo)) {
      return {
        problem: `\`${by.agent}\` may not work in \`${repo}\`: the gate refuses a task for it there (\`workspace_allowed/2\`). Its folders are \`workspace\` and \`workspaces\` in its agent.md.`,
      };
    }
    return { repo, project: workspace.projectOf(repo) };
  }

  /**
   * Why a named shape is not started in `repo`: in the conversation it means a
   * shape of its project, which the repo's project neither sees nor replaces.
   * So `list` there and this start never mean two shapes by one name unsaid.
   */
  private leftBehind(
    { by, source }: ConversationStartRunCommand,
    actor: Extract<ShapeActor, { kind: "agent" }>,
    repo: string,
  ): string | undefined {
    if (source.kind === "drawn" || by.project === actor.project) return;
    const meant = (project: string | null) => {
      const as = { ...actor, project };
      const visible = this.shapes.list().filter((s) => !seeProblem(s, as));
      const found = findForActor(source.ref, visible, as);
      return "shape" in found ? found.shape.scope : undefined;
    };
    const here = this.unitOfWork.run(() => meant(by.project));
    if (here !== `project:${by.project}`) return;
    const there = this.unitOfWork.run(() => meant(actor.project));
    return there === `project:${actor.project}`
      ? undefined
      : `\`${source.ref}\` is a shape of this conversation's project, and a run in \`${repo}\` does not see it: it sees the shapes of that repo's project, the plugins' and the global ones. Start without \`workspace\`, or name one of those.`;
  }

  /**
   * In a task: the repo a start names must be the one the task works in. It is
   * never changed, so nothing but the check comes of it.
   */
  private sameRepo(
    { workspace }: StartRunCommand,
    owner: OwnerTask,
  ): { readonly repo?: string } | { readonly problem: string } {
    if (workspace === undefined) return {};
    const asked = this.newTasks?.repo(owner.agent, workspace);
    if (asked && "problem" in asked) return asked;
    const own = this.newTasks?.repo(owner.agent, owner.workspace);
    if (asked && own && "repo" in own && own.repo === asked.repo) {
      return { repo: asked.repo };
    }
    return {
      problem: `\`${workspace}\` is not the repo of your task, and the repo of a run is that of its task. To work in another repo, create a task with \`workspace\` for an agent there (create_task).`,
    };
  }

  private openedBefore({
    by,
    trigger,
  }: ConversationStartRunCommand): StartAnswer | undefined {
    const task = this.newTasks
      ?.openedFrom(trigger.thread)
      .find((t) => t.cause === trigger.id && t.agent === by.agent);
    if (!task) return undefined;
    const run = this.runs.ofOwnerTask(task.id).find((r) => !r.parent);
    return {
      kind: "opened-before",
      task: task.id,
      ...(run && { run: run.id }),
    };
  }

  /**
   * The server's start: every check of an agent's, but none of the starter's
   * powers or approvals. It cannot wait for the gate, so all steps are the
   * owner's.
   */
  private startOwn({
    owner: asked,
    shape: name,
    parameters,
  }: ServerStartRunCommand): StartAnswer {
    const command = new StartRunCommand(
      { ...asked, project: null },
      { kind: "shape", ref: `global:${name}` },
      parameters,
    );
    const { by } = command;
    const owner = this.ownerTasks.find(by.task);
    const problem =
      ownerProblem(by, owner) ?? (owner && madeForItProblem(owner));
    if (!owner || problem) {
      return refused([{ at: "task", problem: problem ?? ADVICE }]);
    }
    const actor: ShapeActor = {
      kind: "agent",
      agent: by.agent,
      topTask: owner.topTask,
      project: by.project,
    };
    const checked = this.checked(command, actor, owner);
    const problems = [...checked.problems];
    const { shape } = checked.source;
    if (shape && !shape.system) {
      problems.push({
        at: "shape",
        problem: `\`${name}\` is not a shape that the server starts.`,
      });
    }
    if (this.runs.ofOwnerTask(owner.id).length > 0) {
      problems.push({ at: "task", problem: "The task already has a run." });
    }
    const { graph, values, nested } = checked;
    if (graph && agentTargets(graph, values, nested).size > 0) {
      problems.push({
        at: "shape",
        problem: "A run that the server starts has only steps of its owner.",
      });
    }
    if (this.powers.hasNoTools(owner.agent)) {
      problems.push({
        at: "task",
        problem: `\`${owner.agent}\` is offered no tools, so it could not end a step.`,
      });
    }
    const answer = this.store(command, actor, { ...checked, problems }, SERVER);
    return answer.kind === "started"
      ? { ...answer, ...this.firstStep(answer.run.id) }
      : answer;
  }

  /**
   * The engine's first pass, holding back the message of the owner's step: the
   * task that the server made gets it in its first message, so one turn does.
   */
  private firstStep(runId: string) {
    let found: { opening: Opening } | undefined;
    this.steps.transact((announcements) => {
      const view = this.steps.read(runId);
      if (!view) return;
      const plan = settle(view);
      const step = plan.effects.find((e) => e.kind === "step");
      const effects = plan.effects.filter((e) => e !== step);
      this.steps.write(view, { ...plan, effects }, announcements);
      if (step?.kind !== "step") return;
      const delivered = (id: string) =>
        this.runs.changeAttempt({
          ...step.attempt,
          by: { kind: "message", id },
        });
      found = { opening: { body: step.body, delivered } };
    });
    return found;
  }

  private async startAsked(command: StartRunCommand): Promise<StartAnswer> {
    const { by } = command;
    const owner = this.ownerTasks.find(by.task);
    const problem = ownerProblem(by, owner);
    if (!owner || problem) {
      return refused([{ at: "task", problem: problem ?? ADVICE }]);
    }
    const actor: ShapeActor = {
      kind: "agent",
      agent: by.agent,
      topTask: owner.topTask,
      project: by.project,
    };
    const named = this.sameRepo(command, owner);
    if ("problem" in named) {
      return refused([{ at: "workspace", problem: named.problem }]);
    }
    const checked = this.checked(command, actor, owner);
    const gate = await this.gateProblems(checked, owner);
    // What the gate was asked over may have changed while it answered.
    return this.unitOfWork.run(() =>
      this.store(command, actor, {
        ...checked,
        problems: [...checked.problems, ...gate],
        ...(named.repo && { workspace: named.repo }),
      }),
    );
  }

  /** Everything but the gate and the caps. */
  private checked(
    command: StartRunCommand,
    actor: ShapeActor,
    owner: OwnerTask,
  ): Checked {
    return this.unitOfWork.run(() => {
      const source = this.source(command, actor, owner);
      const { graph: drawn, holder } = source;
      if (!drawn || !holder) {
        const { problems } = source;
        return { source, values: {}, nested: [], agents: [], problems };
      }
      const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
      const nested = nestedShapes(drawn, holder, visible, (id) =>
        this.readable(id),
      );
      const { values, problems: wrong } = startValues(
        drawn,
        command.parameters,
        knownShapes(nested),
      );
      const { graph, problems: choices } = chooseAgents(drawn, command.agents);
      return {
        source,
        graph,
        values,
        nested,
        agents: [...agentTargets(graph, values, nested).keys()],
        problems: [...source.problems, ...wrong, ...choices],
      };
    });
  }

  private readable(id: string): Shape | null {
    try {
      return this.shapes.get(id);
    } catch (e) {
      if (e instanceof UnreadableShapeError) return null;
      throw e;
    }
  }

  private source(
    { source }: StartRunCommand,
    actor: ShapeActor,
    owner: OwnerTask,
  ): Source {
    if (source.kind === "drawn") {
      return this.drafted("drawn", source.content, actor, owner, false);
    }
    const made = source.kind === "shape" ? "used" : "adapted";
    const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
    const found = findForActor(source.ref, visible, actor);
    const missing = (problem: string): Source => ({
      made,
      problems: [{ at: "shape", problem }],
    });
    if ("problem" in found) return missing(found.problem);
    const shape = this.shapes.get(found.shape.id, source.version);
    if (!shape) {
      return missing(
        `\`${source.ref}\` has no version ${source.version}; its latest is ${found.shape.version}.`,
      );
    }
    const unstartable = startProblem(shape, actor);
    if (unstartable) return missing(unstartable);
    const ref = { id: shape.id, version: shape.version };
    if (source.kind === "changed") {
      const { name, title, description, whenToUse, notFor } = shape;
      const content = {
        ...source.graph,
        name,
        title,
        description,
        when_to_use: whenToUse,
        not_for: notFor,
      };
      return {
        ...this.drafted("adapted", content, actor, owner, shape.tainted),
        madeFrom: ref,
      };
    }
    // Agents may have gone since it was stored.
    const { problems } = this.check.execute(
      new CheckShapeQuery(actor, shape, owner.workspace, undefined, true),
    );
    return { made, problems, shape, graph: shape.graph, holder: shape };
  }

  private drafted(
    made: RunMade,
    content: unknown,
    actor: ShapeActor,
    owner: OwnerTask,
    tainted: boolean,
  ): Source {
    const by = {
      actor,
      tainted: tainted || owner.tainted,
      task: owner.id,
      workspace: owner.workspace,
    };
    try {
      const shape = this.draft.execute(new DefineShapeCommand(by, content));
      return { made, problems: [], shape, graph: shape.graph, holder: shape };
    } catch (e) {
      if (!(e instanceof ShapeRefusedError)) throw e;
      // The rest is still checked, as far as the graph can be read.
      const read = this.json.read(content);
      if (!("draft" in read) || actor.kind !== "agent") {
        return { made, problems: e.problems };
      }
      const holder = {
        scope: actor.project
          ? (`project:${actor.project}` as const)
          : ("global" as const),
        origin: { kind: "agent" as const, id: actor.agent },
      };
      return { made, problems: e.problems, graph: read.draft.graph, holder };
    }
  }

  /** One question for each agent; only a refusal for good is a problem. */
  private async gateProblems(
    { graph, values, nested }: Checked,
    owner: OwnerTask,
    opens?: Task,
  ): Promise<readonly GraphProblem[]> {
    if (!graph) return [];
    const problems: GraphProblem[] = [];
    for (const [to, places] of agentTargets(graph, values, nested)) {
      if (this.powers.hasNoTools(to)) {
        const problem = `\`${to}\` is offered no tools, so it could not end a step; choose another agent.`;
        for (const at of places) problems.push({ at, problem });
        continue;
      }
      const answer = await this.nodeTasks.check({
        owner: owner.agent,
        ownerTask: owner.id,
        to,
        input: `A step of a workflow, at ${places.join(", ")}.`,
        ...(opens && { opens }),
      });
      if (answer.decision !== "never") continue;
      for (const at of places) problems.push({ at, problem: answer.reason });
    }
    return problems;
  }

  /** The caps and the approval, then the writes. Runs in one transaction. */
  private store(
    command: StartRunCommand,
    actor: ShapeActor,
    checked: Checked,
    server?: typeof SERVER,
    /** The owner's task when it is not stored yet. */
    toBe?: OwnerTask,
  ): StartAnswer {
    const { source, graph, values, nested, agents, workspace } = checked;
    const owner = toBe ?? this.ownerTasks.find(command.by.task);
    const gone = ownerProblem(command.by, owner);
    if (!owner || gone) {
      return refused([{ at: "task", problem: gone ?? ADVICE }]);
    }
    const problems = [...checked.problems];
    const all = this.runs.ofOwnerTask(owner.id);
    if (all.filter((run) => !run.parent).length >= GRAPH_CAPS.runsPerTask) {
      problems.push({
        at: "task",
        problem: `The task has started ${GRAPH_CAPS.runsPerTask} runs, which is the most.`,
      });
    }
    const asked = command.budgetUsd;
    const valid = asked === undefined || (Number.isFinite(asked) && asked > 0);
    if (!valid) {
      problems.push({
        at: "budget",
        problem: "`budget_usd` must be a positive number.",
      });
    }
    const own = smallestLimit(
      valid ? asked : undefined,
      graph?.limits?.budgetUsd,
    );
    const usd = smallestLimit(own, owner.leftUsd);
    if (valid && graph && usd === undefined) {
      problems.push({
        at: "budget",
        problem: "The run needs a limit in money; give it a budget.",
      });
    }
    if (usd !== undefined && usd <= 0) {
      problems.push({
        at: "budget",
        problem: "Nothing is left of the budget of the task.",
      });
    }
    const { shape } = source;
    if (problems.length > 0 || !graph || !shape || usd === undefined) {
      return refused(problems);
    }

    if (!command.approved && !server) {
      const reasons = this.reasons(actor, owner, shape, nested, usd, all);
      if (reasons.length > 0) {
        const reason = reasons.join(" ");
        const version =
          source.madeFrom?.version ??
          (source.made === "used" ? shape.version : undefined);
        return {
          kind: "approval",
          reason,
          usd,
          agents,
          title: shape.title,
          ...(version !== undefined && { version }),
          ...(workspace && { workspace }),
          parameters: values,
          graph: this.json.write(graph),
          nested: everyNested(nested).map(({ key, shape: inner }) => ({
            key,
            id: inner.id,
            version: inner.version,
            graph: this.json.write(inner.graph),
          })),
        };
      }
    }
    if (command.dryRun) return { kind: "checked" };

    if (source.made !== "used") this.shapes.add(shape);
    const at = new Date(this.clock.now()).toISOString();
    const run: StoredRun = {
      id: this.ids.uuid(),
      ownerAgent: owner.agent,
      ownerTask: owner.id,
      shape: { id: shape.id, version: shape.version },
      made: source.made,
      ...(source.madeFrom && { madeFrom: source.madeFrom }),
      status: "open",
      ...(own !== undefined && { budgetUsd: own }),
      counter: 0,
      startedAt: at,
      state: startRun(graph, values),
    };
    this.runs.open(run, {
      runId: run.id,
      revision: 0,
      graph,
      parameters: values,
      shapes: nestedVersions(nested),
      by: server ?? owner.agent,
      why: "start",
      at,
    });
    return { kind: "started", run };
  }

  private reasons(
    actor: ShapeActor,
    owner: OwnerTask,
    shape: Shape,
    nested: readonly NestedShape[],
    usd: number,
    all: ReturnType<RunRepository["ofOwnerTask"]>,
  ): readonly string[] {
    const open = openTopRuns(all).map((run) => ({
      budgetUsd: run.budgetUsd,
      spentUsd: [run, ...runsBelow(all, run.id)]
        .flatMap(({ id }) => this.runs.attempts(id))
        // The cost of a nested run is on the attempts below too.
        .filter((attempt) => attempt.by?.kind !== "run")
        .reduce((sum, attempt) => sum + attempt.costUsd, 0),
    }));
    const total = togetherUsd(usd, open, owner.leftUsd);
    const money =
      total > this.approvalLimitUsd && !owner.humanBudget
        ? `The run may spend $${usd.toFixed(2)}, and with the open runs of this task $${total.toFixed(2)}, above the approval limit of $${this.approvalLimitUsd.toFixed(2)}.`
        : undefined;
    const untrusted = approvalReason(shape, {
      actor,
      specialPowers: this.powers.hasSpecialPowers(owner.agent),
      nested: everyNested(nested).map((n) => n.shape),
    });
    return [money, untrusted].filter((r): r is string => r !== undefined);
  }
}
