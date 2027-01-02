// `advance-run`: reads the world, lets the domain say what follows, and writes
// it. Each read, decision and write is one transaction, so nothing changes in
// between; only the gate is asked outside, and the step after it reads again.
// Nothing is announced before its commit (w4-engine.md, "advance-run").
import type { AttemptKey } from "../../domain/model/attempt.ts";
import {
  agentOf,
  briefOf,
  isAgentStep,
} from "../../domain/model/engine-agent-step.ts";
import type { EngineView, Plan } from "../../domain/model/engine-plan.ts";
import {
  type HandOut,
  handOut,
  settle,
  toHandOut,
} from "../../domain/model/engine-settle.ts";
import { nodeBrief } from "../../domain/model/node-brief.ts";
import { openTopRuns } from "../../domain/model/run-tree.ts";
import type { AdvanceRunPort } from "../../ports/in/advance-run.port.ts";
import type {
  Announce,
  NodeTaskAsk,
  NodeTaskGateway,
} from "../../ports/out/node-task.gateway.ts";
import type { RunRepository } from "../../ports/out/run.repository.ts";
import type { RunStepGateway } from "../../ports/out/run-step.gateway.ts";
import type { AdvanceRunCommand } from "./advance-run.command.ts";

export class AdvanceRunUseCase implements AdvanceRunPort {
  constructor(
    private readonly steps: RunStepGateway,
    private readonly runs: Pick<RunRepository, "attempts" | "ofOwnerTask">,
    private readonly nodeTasks: Pick<NodeTaskGateway, "check">,
  ) {}

  async execute({ runId, giveUp }: AdvanceRunCommand): Promise<void> {
    this.write(runId, (view) => settle(view, giveUp));
    const waiting = this.runs
      .attempts(runId)
      .filter((a) => a.state === "waiting");
    for (const attempt of waiting) await this.give(runId, attempt);
  }

  private async give(runId: string, key: AttemptKey): Promise<void> {
    const ask = this.steps.transact(() => this.askFor(runId, key));
    if (!ask) return;
    const gate = await this.nodeTasks.check(ask);
    this.write(runId, (view) => handOut(view, key, gate));
  }

  private askFor(runId: string, key: AttemptKey): NodeTaskAsk | undefined {
    const view = this.steps.read(runId);
    if (!view) return;
    const attempt = toHandOut(view, key);
    const node = view.run.state.graph.nodes.find((n) => n.id === key.node);
    if (!attempt || !node || !isAgentStep(node)) return;
    return {
      owner: view.run.ownerAgent,
      ownerTask: view.run.ownerTask,
      to: agentOf(view, node),
      input: nodeBrief(briefOf(view, node, attempt)),
    };
  }

  private write(runId: string, decide: (view: EngineView) => HandOut): void {
    this.steps.transact((announcements) => {
      const view = this.steps.read(runId);
      if (!view) return;
      const plan = decide(view);
      if (plan.turnsLow) this.stopTogether(view.run.ownerTask, announcements);
      else this.steps.write(view, plan, announcements);
    });
  }

  /**
   * The turns are those of the task: its open runs stop in one transaction,
   * from the outermost ones, which end those nested in them, and their reports
   * reach the owner as one message.
   */
  private stopTogether(ownerTask: string, announcements: Announce[]): void {
    const runs = openTopRuns(this.runs.ofOwnerTask(ownerTask));
    const stopped = runs.flatMap(({ id }) => {
      const view = this.steps.read(id);
      return view ? [{ view, plan: settle(view) }] : [];
    });
    const reports = stopped.flatMap(({ plan }) =>
      plan.effects.flatMap((e) => (e.kind === "tell" ? [e.body] : [])),
    );
    for (const [index, { view, plan }] of stopped.entries()) {
      // The last write tells them all.
      const told: Plan["effects"] =
        index === stopped.length - 1 && reports.length > 0
          ? [{ kind: "tell", body: reports.join("\n\n") }]
          : [];
      const kept = plan.effects.filter((e) => e.kind !== "tell");
      const effects = [...kept, ...told];
      this.steps.write(view, { ...plan, effects }, announcements);
    }
  }
}
