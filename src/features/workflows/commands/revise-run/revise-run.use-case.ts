// `revise-run`: changes an open run by another graph, values or budget. What
// new steps need is checked as `start-run` does, and the gate is asked between
// two transactions. The second collects what happened, as `decide-node` does,
// lets the domain change the run, and stores it all at once.
import type { Clock } from "../../../../core/shared/clock.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import { ShapeRefusedError } from "../../domain/errors/shape-refused.error.ts";
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import { budgetShares } from "../../domain/model/budget-shares.ts";
import { USED } from "../../domain/model/engine-limits.ts";
import { money } from "../../domain/model/engine-money.ts";
import { EngineDraft } from "../../domain/model/engine-plan.ts";
import {
  budgetChange,
  executionProblems,
  goOn,
  keptChoices,
  newTargets,
  valuesOn,
  waitsForLimit,
} from "../../domain/model/engine-revise.ts";
import { begin, collect } from "../../domain/model/engine-settle.ts";
import type { Graph } from "../../domain/model/graph.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import {
  freeUsd,
  type RunMoney,
  shortAbove,
  togetherUsd,
} from "../../domain/model/run-money.ts";
import {
  agentTargets,
  chooseAgents,
  everyNested,
  fixedShapes,
  keptNested,
  knownShapes,
  type NestedShape,
  nestedShapes,
  nestedVersions,
} from "../../domain/model/run-nodes.ts";
import type {
  ReviseAnswer,
  RevisionSeen,
  RunRequester,
} from "../../domain/model/run-request.ts";
import { reviseRun } from "../../domain/model/run-revision.ts";
import {
  openTopRuns,
  runsBelow,
  treeCostUsd,
} from "../../domain/model/run-tree.ts";
import type { Shape, ShapeVersionRef } from "../../domain/model/shape.ts";
import {
  approvalReason,
  type ShapeActor,
  seeProblem,
} from "../../domain/model/shape-access.ts";
import type { StoredRun } from "../../domain/model/stored-run.ts";
import type { DefineShapePort } from "../../ports/in/define-shape.port.ts";
import type { ReviseRunPort } from "../../ports/in/revise-run.port.ts";
import type { AgentPowerReader } from "../../ports/out/agent-power.reader.ts";
import type {
  Announce,
  NodeTaskGateway,
} from "../../ports/out/node-task.gateway.ts";
import type {
  OwnerTask,
  OwnerTaskReader,
} from "../../ports/out/owner-task.reader.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { RunStepGateway } from "../../ports/out/run-step.gateway.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ShapeJsonGateway } from "../../ports/out/shape-json.gateway.ts";
import type { ShapePartsReader } from "../../ports/out/shape-parts.reader.ts";
import { DefineShapeCommand } from "../define-shape/define-shape.command.ts";
import type { ReviseRunCommand } from "./revise-run.command.ts";

type Refusal = Extract<ReviseAnswer, { kind: "refused" }>;

/** How often a revision is prepared before it gives up on a run that changes. */
const TRIES = 3;
/** The run has another revision than the one that was prepared for. */
const CHANGED = Symbol("changed");

/** What is read and checked before the gate is asked. */
type Prepared = {
  readonly run: StoredRun;
  readonly actor: ShapeActor;
  /** Absent when the graph given cannot be read. */
  readonly graph?: Graph;
  /** The shape that the graph given makes. */
  readonly drafted?: Shape;
  readonly nested: readonly NestedShape[];
  readonly versions: Readonly<Record<string, ShapeVersionRef>>;
  /** What the run nests now. */
  readonly old: readonly NestedShape[];
  /** The nested shapes that the run did not have. */
  readonly added: readonly NestedShape[];
  readonly targets: ReadonlyMap<string, readonly string[]>;
  readonly problems: readonly GraphProblem[];
};

// The check of the graph as a shape and that of the revision find the same.
const refused = (problems: readonly GraphProblem[]): Refusal => ({
  kind: "refused",
  problems: [
    ...new Map(problems.map((p) => [`${p.at}: ${p.problem}`, p])).values(),
  ],
});

const no = (problem: string, at = "run"): Refusal => refused([{ at, problem }]);

const over = (runId: string): Refusal =>
  no(`The run \`${runId}\` is over and cannot be revised; start a new one.`);

export class ReviseRunUseCase implements ReviseRunPort {
  constructor(
    private readonly steps: RunStepGateway,
    private readonly runs: Pick<
      RunRepository,
      | "get"
      | "save"
      | "graphs"
      | "addGraph"
      | "ofOwnerTask"
      | "attempts"
      | "changeAttempt"
    >,
    private readonly shapes: Pick<ShapeRepository, "list" | "get">,
    private readonly parts: ShapePartsReader,
    private readonly json: ShapeJsonGateway,
    /** `define-shape` over a store that keeps nothing. */
    private readonly draft: DefineShapePort,
    private readonly ownerTasks: OwnerTaskReader,
    private readonly nodeTasks: Pick<NodeTaskGateway, "check" | "state">,
    private readonly powers: AgentPowerReader,
    private readonly clock: Pick<Clock, "now">,
    private readonly approvalLimitUsd: number,
  ) {}

  /**
   * Somebody else may revise the run while the gate is asked. Then what was
   * prepared is of a run that is no more, and all of it is done again.
   */
  async execute(command: ReviseRunCommand): Promise<ReviseAnswer> {
    for (let tried = 0; tried < TRIES; tried++) {
      const prepared = this.steps.transact(() => this.prepare(command));
      if ("kind" in prepared) return prepared;
      const gate = await this.gateProblems(prepared);
      const answer = this.steps.transact((announcements) =>
        this.apply(
          command,
          { ...prepared, problems: [...prepared.problems, ...gate] },
          announcements,
        ),
      );
      if (answer !== CHANGED) return answer;
    }
    return no(
      `The run \`${command.runId}\` changed meanwhile, each time it was being revised; look at it again with \`workflow\` (\`action: "status"\`, \`run: "${command.runId}"\`) and try once more.`,
    );
  }

  /** The run and its owner's task, when `by` may revise it now. */
  private open({ by, runId }: ReviseRunCommand) {
    const run = this.runs.get(runId);
    if (!run) return no(`There is no run \`${runId}\`.`);
    if (
      by !== "human" &&
      (by.agent !== run.ownerAgent || by.task !== run.ownerTask)
    ) {
      return no(
        `Only the owner of the run \`${runId}\`, from its task, or the human revises it.`,
      );
    }
    const owner = this.ownerTasks.find(run.ownerTask);
    if (run.status !== "open" || !owner || Task.isFinal(owner.state)) {
      return over(runId);
    }
    return { run, owner };
  }

  private prepare(command: ReviseRunCommand): Prepared | Refusal {
    const found = this.open(command);
    if ("kind" in found) return found;
    const { run, owner } = found;
    const { by, change } = command;
    const actor: ShapeActor = {
      kind: "agent",
      agent: run.ownerAgent,
      topTask: owner.topTask,
      project: by === "human" ? this.projectOf(run) : by.project,
    };
    const stored = this.runs.graphs(run.id).at(-1)?.shapes ?? {};
    const old = fixedShapes(run.state.graph, stored, (ref) =>
      this.readable(ref.id, ref.version),
    );
    const drawn =
      change.graph === undefined
        ? {
            graph: run.state.graph,
            nested: old,
            versions: stored,
            problems: [],
          }
        : this.drawn(run, change.graph, actor, owner, old);
    const { graph, nested } = drawn;
    if (!graph) {
      return { run, actor, ...drawn, old, added: [], targets: new Map() };
    }
    const had = new Set(everyNested(old).map((n) => n.shape.id));
    const values = valuesOn(graph, {
      ...run.state.parameters,
      ...change.parameters,
    });
    return {
      run,
      actor,
      ...drawn,
      old,
      added: everyNested(nested).filter((n) => !had.has(n.shape.id)),
      targets: newTargets(
        agentTargets(run.state.graph, run.state.parameters, old),
        agentTargets(graph, values, nested),
      ),
    };
  }

  /** A graph given as JSON, checked as the graph of a changed shape is. */
  private drawn(
    run: StoredRun,
    given: Readonly<Record<string, unknown>>,
    actor: ShapeActor,
    owner: OwnerTask,
    old: readonly NestedShape[],
  ): Pick<Prepared, "graph" | "drafted" | "nested" | "versions" | "problems"> {
    const before = { graph: run.state.graph, nested: old };
    const none = { nested: [], versions: {} };
    const shape = this.readable(run.shape.id, run.shape.version);
    if (!shape) {
      const problem = "The shape of the run cannot be read.";
      return { ...none, problems: [{ at: "shape", problem }] };
    }
    const { name, title, description, whenToUse, notFor } = shape;
    const content = {
      ...given,
      name,
      title,
      description,
      when_to_use: whenToUse,
      not_for: notFor,
    };
    let drafted: Shape | undefined;
    let graph: Graph | undefined;
    let problems: readonly GraphProblem[] = [];
    const read = this.json.read(content);
    const stays =
      "draft" in read ? keptNested(before, read.draft.graph, []) : [];
    try {
      drafted = this.draft.execute(
        new DefineShapeCommand(
          {
            actor,
            tainted: shape.tainted || owner.tainted,
            task: owner.id,
            workspace: owner.workspace,
          },
          content,
          "ephemeral",
          undefined,
          false,
          everyNested(stays).map((n) => n.shape),
        ),
      );
      graph = drafted.graph;
    } catch (e) {
      if (!(e instanceof ShapeRefusedError)) throw e;
      // The rest is still checked, as far as the graph can be read.
      problems = e.problems;
      if ("draft" in read) graph = read.draft.graph;
    }
    if (!graph) return { ...none, problems };
    const chosen = chooseAgents(graph, keptChoices(run.state.graph, graph));
    const visible = this.shapes.list().filter((s) => !seeProblem(s, actor));
    const holder = drafted ?? shape;
    const nested = keptNested(
      before,
      chosen.graph,
      nestedShapes(chosen.graph, holder, visible, (id) => this.readable(id)),
    );
    return {
      graph: chosen.graph,
      ...(drafted && { drafted }),
      nested,
      versions: nestedVersions(nested),
      problems,
    };
  }

  private readable(id: string, version?: number): Shape | null {
    try {
      return this.shapes.get(id, version);
    } catch (e) {
      if (e instanceof UnreadableShapeError) return null;
      throw e;
    }
  }

  /** For a revision by the human: the project that the run's shape is of. */
  private projectOf({ shape }: StoredRun): string | null {
    const scope = this.readable(shape.id, shape.version)?.scope;
    return scope?.startsWith("project:")
      ? scope.slice("project:".length)
      : null;
  }

  private async gateProblems({
    run,
    targets,
  }: Prepared): Promise<readonly GraphProblem[]> {
    const problems: GraphProblem[] = [];
    for (const [to, places] of targets) {
      const answer = await this.nodeTasks.check({
        owner: run.ownerAgent,
        ownerTask: run.ownerTask,
        to,
        input: `A step of a workflow, at ${places.join(", ")}.`,
      });
      if (answer.decision !== "never") continue;
      for (const at of places) problems.push({ at, problem: answer.reason });
    }
    return problems;
  }

  private apply(
    command: ReviseRunCommand,
    prepared: Prepared,
    announcements: Announce[],
  ): ReviseAnswer | typeof CHANGED {
    const found = this.open(command);
    if ("kind" in found) return found;
    const { run, owner } = found;
    if (run.state.revision !== prepared.run.state.revision) return CHANGED;
    const { by, change, runId } = command;
    const view = this.steps.read(runId);
    if (!view) return over(runId);
    const draft = new EngineDraft(view, begin);
    // First what happened since the last tick: it may change what may change.
    collect(draft);
    // A refused revision still keeps what was collected.
    const keep = <A extends ReviseAnswer>(answer: A): A => {
      if (!command.dryRun) {
        this.steps.write(view, draft.plan(), announcements);
      }
      return answer;
    };
    const { graph, nested } = prepared;
    if (!graph) return keep(refused(prepared.problems));

    const result = reviseRun(draft.run, graph, {
      by: by === "human" ? "human" : "agent",
      reason: change.reason,
      known: {
        ...this.parts.usableBy(prepared.actor, owner.workspace),
        shapes: knownShapes(nested),
      },
      ...(change.parameters && { values: change.parameters }),
    });
    const budget = budgetChange(
      run.budgetUsd,
      change.budgetUsd,
      { old: run.state.graph, graph },
      {
        spentUsd: this.spentUsd(runId),
        ...(owner.leftUsd !== undefined && { taskLeftUsd: owner.leftUsd }),
      },
    );
    const problems = [
      ...prepared.problems,
      ...("problems" in result ? result.problems : []),
      ...budget.problems,
      ...(budget.addedUsd > 0 && budget.usd !== undefined
        ? this.nestedMoneyProblems(run, budget.usd)
        : []),
      ...("run" in result
        ? executionProblems(draft.run, result.run, run.parent !== undefined)
        : []),
    ];
    if (problems.length > 0 || !("run" in result)) {
      return keep(refused(problems));
    }
    const seen = this.seen(prepared, graph, budget.usd);
    if (by !== "human" && !command.approved) {
      const raised = budget.addedUsd > 0 ? budget.usd : undefined;
      const reasons = [
        raised === undefined ? undefined : this.money(run, owner, raised),
        this.untrusted(prepared),
      ].filter((r): r is string => r !== undefined);
      if (reasons.length > 0) {
        const usd = budget.usd ?? owner.leftUsd ?? 0;
        const reason = reasons.join(" ");
        return keep({ kind: "approval", reason, usd, seen });
      }
    }
    if (command.dryRun) return { kind: "checked", seen };

    goOn(draft, result.run, run.parent !== undefined);
    const plan = draft.plan();
    const { usd } = budget;
    this.steps.write(
      view,
      {
        ...plan,
        ...(plan.run && {
          run: { ...plan.run, ...(usd !== undefined && { budgetUsd: usd }) },
        }),
      },
      announcements,
    );
    this.runs.addGraph({
      runId,
      revision: result.run.revision,
      graph,
      parameters: result.run.parameters,
      shapes: prepared.versions,
      by: by === "human" ? "human" : by.agent,
      why: change.reason,
      at: new Date(this.clock.now()).toISOString(),
    });
    this.below(run, budget.addedUsd);
    const stored = this.runs.get(runId);
    return stored ? { kind: "revised", run: stored, seen } : over(runId);
  }

  private seen(
    { run, old, nested }: Prepared,
    graph: Graph,
    usd: number | undefined,
  ): RevisionSeen {
    const shown = (of: Graph, inner: readonly NestedShape[]) => ({
      graph: this.json.write(of),
      nested: everyNested(inner).map(({ key, shape }) => ({
        key,
        id: shape.id,
        version: shape.version,
        graph: this.json.write(shape.graph),
      })),
    });
    const before = run.budgetUsd;
    const after = usd ?? before;
    return {
      title: this.readable(run.shape.id, run.shape.version)?.title ?? "",
      revision: run.state.revision,
      budgetUsd: {
        ...(before !== undefined && { before }),
        ...(after !== undefined && { after }),
      },
      before: shown(run.state.graph, old),
      after: shown(graph, nested),
    };
  }

  private spentUsd(runId: string): number {
    return treeCostUsd(
      runId,
      (id) => this.runs.attempts(id),
      (id) => this.nodeTasks.state(id)?.costUsd,
    );
  }

  /** What an open run has spent and what its open steps may still spend. */
  private moneyOf(run: StoredRun): RunMoney | undefined {
    const view = this.steps.read(run.id);
    if (!view) return;
    const { spentUsd, promisedUsd } = money(new EngineDraft(view, begin));
    const { id, budgetUsd } = run;
    return { id, budgetUsd, spentUsd, promisedUsd };
  }

  /**
   * Why a nested run cannot have `usd`: what it may still spend then has to
   * be money that no run above has spent or promised to another step.
   */
  private nestedMoneyProblems(
    run: StoredRun,
    usd: number,
  ): readonly GraphProblem[] {
    const chain: RunMoney[] = [];
    for (let below = run; below.parent; ) {
      const above = this.runs.get(below.parent.runId);
      if (!above) break;
      const held = this.moneyOf(above);
      if (held) {
        const rest = (below.budgetUsd ?? 0) - this.spentUsd(below.id);
        const promisedUsd = held.promisedUsd - Math.max(0, rest);
        chain.push({ ...held, promisedUsd });
      }
      below = above;
    }
    const short = shortAbove(Math.max(0, usd - this.spentUsd(run.id)), chain);
    if (!short) return [];
    const problem = `The run \`${short.id}\` above has $${short.usd.toFixed(2)} too little to spare for this: raise its budget by $${short.usd.toFixed(2)} first.`;
    return [{ at: "budget", problem }];
  }

  /** Why a budget of `usd` needs an approval, as at the start. */
  private money(
    run: StoredRun,
    owner: OwnerTask,
    usd: number,
  ): string | undefined {
    if (owner.humanBudget) return;
    const all = this.runs.ofOwnerTask(run.ownerTask);
    const others = openTopRuns(all)
      .filter((other) => other.id !== run.id)
      .filter((other) => !runsBelow(all, other.id).some((b) => b.id === run.id))
      .map((other) => ({
        budgetUsd: other.budgetUsd,
        spentUsd: this.spentUsd(other.id),
      }));
    const total = togetherUsd(usd, others, owner.leftUsd);
    return total > this.approvalLimitUsd
      ? `The run may spend $${usd.toFixed(2)}, and with the open runs of this task $${total.toFixed(2)}, above the approval limit of $${this.approvalLimitUsd.toFixed(2)}.`
      : undefined;
  }

  /** Why shapes that the revision newly nests need an approval. */
  private untrusted({
    drafted,
    added,
    actor,
    run,
  }: Prepared): string | undefined {
    if (!drafted || added.length === 0) return;
    return approvalReason(drafted, {
      actor,
      specialPowers: this.powers.hasSpecialPowers(run.ownerAgent),
      nested: added.map((n) => n.shape),
    });
  }

  /**
   * The nested runs below the revised one: what waited for a limit asks again,
   * and those that ran out of money get what was added above them, as far as
   * the run above each has it free.
   */
  private below(run: StoredRun, addedUsd: number): void {
    const all = this.runs
      .ofOwnerTask(run.ownerTask)
      .filter((r) => r.status === "open");
    // Hours that are over take the place of the budget as the reason, so a run
    // that waits for them may be out of money too.
    const outOfMoney = (id: string): boolean => {
      const reasons = this.runs.attempts(id).map((a) => a.reason);
      if (reasons.includes(USED.budget)) return true;
      const budgetUsd = this.runs.get(id)?.budgetUsd;
      if (budgetUsd === undefined || !reasons.includes(USED.hours)) {
        return false;
      }
      const spentUsd = this.spentUsd(id);
      const none = { promisedUsd: 0, waiting: [] };
      return budgetShares({ budgetUsd, spentUsd, ...none }).ranOut;
    };
    const ranOut = (id: string): boolean =>
      outOfMoney(id) || all.some((r) => r.parent?.runId === id && ranOut(r.id));
    const give = (parent: string, usd: number) => {
      const out = all.filter((r) => r.parent?.runId === parent && ranOut(r.id));
      const above = out.length > 0 ? this.runs.get(parent) : null;
      const held = above && this.moneyOf(above);
      if (!held) return;
      let free = freeUsd(held);
      for (const { id } of out) {
        const child = this.runs.get(id);
        if (child?.budgetUsd === undefined) continue;
        const cost = this.spentUsd(id);
        // What it spent past its budget is counted already, so it adds nothing.
        const past = Math.max(0, cost - child.budgetUsd);
        const share = Math.min(usd / out.length, free + past);
        if (share <= 0) continue;
        free -= Math.max(0, share - past);
        this.runs.save({ ...child, budgetUsd: child.budgetUsd + share });
        give(id, share);
      }
    };
    if (addedUsd > 0) give(run.id, addedUsd);
    for (const { id } of runsBelow(all, run.id)) {
      for (const attempt of this.runs.attempts(id)) {
        if (!waitsForLimit(attempt.reason)) continue;
        const { reason: _, ...rest } = attempt;
        this.runs.changeAttempt({ ...rest, told: false });
      }
    }
  }
}
