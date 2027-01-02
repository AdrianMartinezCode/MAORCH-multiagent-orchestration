// `finish-node`: the outcome and the outputs of a step, checked at once so that
// its agent can correct them in the same turn. A step with a task keeps them on
// its attempt and goes on until the task ends; the last call counts. A step of
// the owner ends at once.
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { Attempt } from "../../domain/model/attempt.ts";
import { finished } from "../../domain/model/engine-agent-step.ts";
import { isOwnerStep } from "../../domain/model/engine-owner-step.ts";
import { EngineDraft } from "../../domain/model/engine-plan.ts";
import { begin } from "../../domain/model/engine-settle.ts";
import type { GraphNode } from "../../domain/model/graph.ts";
import {
  itemProblems,
  outcomeProblems,
  outputProblems,
} from "../../domain/model/run-outputs.ts";
import type { StoredRun } from "../../domain/model/stored-run.ts";
import type {
  FinishNodeAnswer,
  FinishNodePort,
} from "../../ports/in/finish-node.port.ts";
import type {
  Announce,
  NodeTaskGateway,
} from "../../ports/out/node-task.gateway.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { RunStepGateway } from "../../ports/out/run-step.gateway.ts";
import type { FinishNodeCommand } from "./finish-node.command.ts";

const refused = (...problems: readonly string[]): FinishNodeAnswer => ({
  kind: "refused",
  problems,
});

/** A step that the caller could mean. */
type Candidate = {
  readonly run: StoredRun;
  readonly attempt: Attempt;
  readonly node: GraphNode;
  /** A step of the owner, not the step that its task is. */
  readonly own: boolean;
};

const called = ({ run, attempt }: Candidate): string => {
  const item =
    attempt.item === undefined ? "" : ` item \`${attempt.item + 1}\``;
  return `run \`${run.id}\` node \`${attempt.node}\`${item}`;
};

const NO_STEP = "This task is no step of a workflow run.";
const OVER = "This step is over, or its owner decides it now.";

export class FinishNodeUseCase implements FinishNodePort {
  constructor(
    private readonly steps: RunStepGateway,
    private readonly runs: Pick<
      RunRepository,
      "get" | "attempts" | "changeAttempt" | "ofOwnerTask" | "attemptOfTask"
    >,
    private readonly nodeTasks: Pick<NodeTaskGateway, "state">,
  ) {}

  execute(command: FinishNodeCommand): FinishNodeAnswer {
    return this.steps.transact((announcements) =>
      this.store(command, announcements),
    );
  }

  private store(
    command: FinishNodeCommand,
    announcements: Announce[],
  ): FinishNodeAnswer {
    const { outcome, outputs } = command;
    const found = this.find(command);
    if ("kind" in found) return found;
    const { run, attempt, node, own } = found;
    if (node.kind === "end") return refused("There is no such step.");
    // One item of a `for_each` returns what the node declares, not the lists.
    const perItem =
      attempt.item !== undefined &&
      (node.kind === "agent" || node.kind === "workflow");
    const problems = perItem
      ? itemProblems(node, outcome, outputs)
      : [
          ...outcomeProblems(node.outcomes, outcome),
          ...outputProblems(node, outputs),
        ];
    if (problems.length > 0) return refused(...problems);
    const stored = { ...attempt, outcome, outputs };
    if (!own) {
      this.runs.changeAttempt(stored);
      return { kind: "stored" };
    }
    const view = this.steps.read(run.id);
    if (!view) return refused("The run of this step is over.");
    const draft = new EngineDraft(view, begin);
    draft.beginAnew();
    const { ownerReminded: _, ...ended } = stored;
    finished(draft, ended);
    this.steps.write(view, draft.plan(), announcements);
    return command.tellOwn ? { kind: "stored", own } : { kind: "stored" };
  }

  /** The one step that the call means, or why there is none. */
  private find({ by, step }: FinishNodeCommand): Candidate | FinishNodeAnswer {
    const mine = this.ownSteps(by);
    const theirs = this.taskStep(by);
    const named =
      step.run !== undefined ||
      step.node !== undefined ||
      step.item !== undefined;
    const matches = (c: Candidate) =>
      (step.run === undefined || c.run.id === step.run) &&
      (step.node === undefined || c.attempt.node === step.node) &&
      (step.item === undefined || c.attempt.item === step.item - 1);
    let found = [...mine, ...(theirs && "run" in theirs ? [theirs] : [])];
    if (named) {
      // A step of its own runs comes first when the call names it.
      const ownNamed = mine.filter(matches);
      found = ownNamed.length > 0 ? ownNamed : found.filter(matches);
    }
    const [first, second] = found;
    if (first && !second) return first;
    if (first) {
      return refused(
        `More than one step can be meant. Name one with \`run\` and \`node\`: ${found.map(called).join("; ")}.`,
      );
    }
    if (named) return refused(this.notYours(by, step));
    return theirs && "kind" in theirs ? theirs : refused(NO_STEP);
  }

  /** The running steps of the owner in the runs of the caller's task. */
  private ownSteps(by: FinishNodeCommand["by"]): Candidate[] {
    const { runs } = this;
    return runs.ofOwnerTask(by.task).flatMap(({ id, status }) => {
      const run = status === "open" ? runs.get(id) : null;
      if (!run || run.ownerAgent !== by.agent) return [];
      return runs.attempts(id).flatMap((attempt) => {
        const node = run.state.graph.nodes.find((n) => n.id === attempt.node);
        return attempt.state === "running" && node && isOwnerStep(node)
          ? [{ run, attempt, node, own: true }]
          : [];
      });
    });
  }

  /** The step that the caller's task is, or why it cannot be finished. */
  private taskStep(
    by: FinishNodeCommand["by"],
  ): Candidate | FinishNodeAnswer | undefined {
    const { runs, nodeTasks } = this;
    const attempt = runs.attemptOfTask(by.task);
    if (!attempt) return;
    const task = nodeTasks.state(by.task);
    if (!task || task.agent !== by.agent) {
      return refused("This step is the task of another agent.");
    }
    const run = runs.get(attempt.runId);
    if (run?.status !== "open") return refused("The run of this step is over.");
    if (attempt.state !== "running" || Task.isFinal(task.state)) {
      return refused(OVER);
    }
    const node = run.state.graph.nodes.find((n) => n.id === attempt.node);
    if (!node) return refused("There is no such step.");
    return { run, attempt, node, own: false };
  }

  /** Why the named step is none that the caller may finish. */
  private notYours(
    by: FinishNodeCommand["by"],
    { run, node, item }: FinishNodeCommand["step"],
  ): string {
    const name = [
      ...(item === undefined ? [] : [`item ${item}`]),
      ...(node === undefined ? [] : [`node \`${node}\``]),
      ...(run === undefined ? [] : [`run \`${run}\``]),
    ].join(" of ");
    return `You have no step ${name} to finish: a step is finished by who does it, while it runs. Steps of your runs that run now and are yours: ${this.ownSteps(by).map(called).join("; ") || "none"}.`;
  }
}
