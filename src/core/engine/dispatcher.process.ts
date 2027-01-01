import type { AgentId } from "../agent/domain/model/agent-id.ts";
import type {
  AgentSpec,
  RunnerName,
} from "../agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../agent/ports/out/agent-folder.reader.ts";
import {
  describeDecision,
  type GateResult,
} from "../gate/domain/model/gate-result.ts";
import type { ActionPolicy } from "../gate/ports/out/action.policy.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { MessageQueue } from "../message/ports/out/message.queue.ts";
import { GetThreadContextQuery } from "../message/queries/get-thread-context/get-thread-context.query.ts";
import type { Clock } from "../shared/clock.ts";
import type { EventPublisher } from "../shared/event.publisher.ts";
import { FailTaskRunCommand } from "../task/commands/fail-task-run/fail-task-run.command.ts";
import { overBudget } from "../task/domain/model/task-budget.ts";
import type { FailTaskRunPort } from "../task/ports/in/fail-task-run.port.ts";
import type { FindThreadTaskPort } from "../task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../task/queries/find-thread-task/find-thread-task.query.ts";
import type { TurnOutcome, TurnResult } from "../turn/domain/model/turn.ts";
import type { AgentRunner } from "../turn/ports/out/agent.runner.ts";
import { afterTurn } from "./after-turn.ts";
import { DenyTurnCommand } from "./deny-turn/deny-turn.command.ts";
import type { DenyTurnPort } from "./deny-turn/deny-turn.port.ts";
import type { ThreadContextReads } from "./entity-use-cases.ts";
import { HeldAgentsRegistry } from "./held-agents.registry.ts";
import { ReleaseTurnCommand } from "./release-turn/release-turn.command.ts";
import type { ReleaseTurnPort } from "./release-turn/release-turn.port.ts";
import {
  CANCELLED,
  type RunningTurnRegistry,
} from "./running-turn.registry.ts";
import { StartTurnCommand } from "./start-turn/start-turn.command.ts";
import type { StartTurnPort } from "./start-turn/start-turn.port.ts";
import { UnclaimTurnCommand } from "./unclaim-turn/unclaim-turn.command.ts";
import type { UnclaimTurnPort } from "./unclaim-turn/unclaim-turn.port.ts";
import { isBusy, logBusy, whenFree } from "./when-free.ts";

export type DispatcherDeps = {
  queue: Pick<
    MessageQueue,
    "activeBefore" | "claimNext" | "exhausted" | "fail"
  >;
  findThreadTask: FindThreadTaskPort;
  getThreadContext: ThreadContextReads["getThreadContext"];
  startTurn: StartTurnPort;
  unclaimTurn: UnclaimTurnPort;
  denyTurn: DenyTurnPort;
  releaseTurn: ReleaseTurnPort;
  failTaskRun: FailTaskRunPort;
  /** Looked up on every claim, so an agent folder added while running is found. */
  agents: (id: AgentId) => AgentFolderReader | undefined;
  /** Agents with `kind: instantiated`, read on every claim (ADR 0049). Default: none. */
  instantiated?: (() => AgentId[]) | undefined;
  /** Agent → `max_concurrent_tasks`, read on every claim (ADR 0067). Default: none. */
  taskLimits?: (() => Record<AgentId, number>) | undefined;
  /** A runner per runner kind, picked by `spec.runner` on every turn (ADR 0081). */
  runners: Partial<Record<RunnerName, AgentRunner>>;
  /** Checks each turn before it runs (`turn_limit/1`, ADR 0035). */
  gate: ActionPolicy;
  /** Paces the queue poll in `runUntilIdle`. */
  clock: Clock;
  events?: EventPublisher | undefined;
  onTurn?: ((outcome: TurnOutcome) => void) | undefined;
  /** Running turns the human can cancel (ADR 0058). */
  cancels?: RunningTurnRegistry | undefined;
};

export type RunUntilIdleOptions = {
  maxTurns?: number;
  parallel?: number;
  pollMs?: number;
  onTick?: () => void;
  /** While true, no new turn starts; running ones finish (a restart, ADR 0091). */
  hold?: () => boolean;
};

export type RunUntilIdleResult = {
  turns: number;
  stopped: "idle" | "paused" | "max_turns" | "held";
};

/** What one `runUntilIdle` counts while it runs. */
type Pass = {
  opts: RunUntilIdleOptions;
  parallel: number;
  pollMs: number;
  running: Set<Promise<void>>;
  started: number;
  turns: number;
  /** When the held agents are asked again, and `turns` at the last time. */
  retryAt: number;
  turnsAtRetry: number;
};

/** The gate's fail-closed rule (ADR 0031): the rules did not load or answer. */
const RULES_ERROR = "rules_error/0";

const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : String(e);

/**
 * Claims queued messages one at a time and hands each to the runner for its
 * agent's runner kind (ADR 0020, 0081).
 */
export class DispatcherProcess {
  /** Writes about claimed messages that wait for the database to be free. */
  private waiting = 0;
  private readonly held: HeldAgentsRegistry;
  /** Turns a runner has now. */
  private delivering = 0;
  /** The `hold` of the latest `runUntilIdle`. */
  private hold: (() => boolean) | undefined;

  constructor(private readonly deps: DispatcherDeps) {
    this.held = new HeldAgentsRegistry(deps.queue, (id) => deps.agents(id));
  }

  /**
   * Whether messages stay queued on purpose: some agent's rules do not load, or
   * a restart waits for the running turns. The watchdog does not count that wait.
   */
  get holding(): boolean {
    return this.held.holding() || (this.hold?.() ?? false);
  }

  /** A write about a claimed message: it must happen, or the claim stays (ADR 0187). */
  private async write<T>(what: string, fn: () => T): Promise<T> {
    this.waiting++;
    try {
      return await whenFree(this.deps.clock, what, fn);
    } finally {
      this.waiting--;
    }
  }

  /**
   * Claims the next queued message and runs its turn. "idle" when nothing is
   * queued; "paused" when the rules do not load, with the message left queued.
   */
  async runOnce(): Promise<"worked" | "idle" | "paused"> {
    this.held.askAgain();
    const message = this.claim();
    if (!message) return "idle";
    const outcome = await this.dispatch(message);
    if (outcome === "paused") return "paused";
    this.deps.onTurn?.(outcome);
    return "worked";
  }

  /**
   * Runs turns until nothing is claimable and none is running. An agent whose
   * rules do not load keeps its messages queued while the others run; it is
   * asked again, at most once per `pollMs`, while a turn runs or after one
   * ended, and a pass that still holds it ends "paused". Up to `parallel`
   * turns run at once (ADR 0050), never two of one instance (the claim skips
   * busy ones, ADR 0049). A freed slot is refilled at once; while slots are
   * free, the queue is polled every `pollMs` for messages that arrive during
   * long turns, and `onTick` runs (schedules).
   * With `parallel: 1` turns run one after another. The gate's turn limit ends loops;
   * `maxTurns` (turns started) is only a guard for tests.
   */
  async runUntilIdle(
    opts: RunUntilIdleOptions = {},
  ): Promise<RunUntilIdleResult> {
    this.hold = opts.hold;
    const pass = this.newPass(opts);
    this.held.askAgain();
    for (;;) {
      const locked = this.poll(pass);
      if (pass.running.size === 0 && (!locked || opts.hold?.())) {
        return { turns: pass.turns, stopped: this.stopReason(pass) };
      }
      // A waiting write holds `room` shut: poll, so free slots fill after it.
      const timed = locked || this.waiting > 0 || this.room(pass);
      await Promise.race(
        timed
          ? [...pass.running, this.deps.clock.sleep(pass.pollMs)]
          : pass.running,
      );
    }
  }

  private newPass(opts: RunUntilIdleOptions): Pass {
    const pollMs = opts.pollMs ?? 1000;
    return {
      opts,
      parallel: Math.max(1, opts.parallel ?? 1),
      pollMs,
      running: new Set(),
      started: 0,
      turns: 0,
      retryAt: this.deps.clock.now() + pollMs,
      turnsAtRetry: 0,
    };
  }

  /** Whether one more turn may start now. */
  private room({ opts, parallel, running, started }: Pass): boolean {
    return (
      !opts.hold?.() &&
      // A turn whose end is not written yet: its message may look claimable.
      this.waiting === 0 &&
      running.size < parallel &&
      (opts.maxTurns === undefined || started < opts.maxTurns)
    );
  }

  /** One round of the queue; true when it found the database locked. */
  private poll(pass: Pass): boolean {
    try {
      pass.opts.onTick?.();
      this.askHeldAgain(pass);
      this.fill(pass);
      return false;
    } catch (err) {
      // Nothing was claimed or fired: the next poll tries again (ADR 0187).
      if (!isBusy(err)) throw err;
      logBusy("queue poll", err);
      return true;
    }
  }

  /**
   * Only beside a running turn, or after one ended (with `parallel: 1` none
   * runs here): alone, a held agent would spin the pass.
   */
  private askHeldAgain(pass: Pass): void {
    if (
      (this.delivering > 0 || pass.turns > pass.turnsAtRetry) &&
      this.deps.clock.now() >= pass.retryAt
    ) {
      this.held.askAgain();
      pass.turnsAtRetry = pass.turns;
      pass.retryAt = this.deps.clock.now() + pass.pollMs;
    }
  }

  private fill(pass: Pass): void {
    while (this.room(pass)) {
      const message = this.claim();
      if (!message) break;
      this.start(pass, message);
    }
  }

  private start(pass: Pass, message: Message): void {
    pass.started++;
    const run: Promise<void> = this.dispatch(message)
      .then((outcome) => {
        if (outcome === "paused") {
          pass.started--;
          return;
        }
        pass.turns++;
        this.deps.onTurn?.(outcome);
      })
      .finally(() => pass.running.delete(run));
    pass.running.add(run);
  }

  /** Why a pass with nothing running ends. */
  private stopReason(pass: Pass): RunUntilIdleResult["stopped"] {
    if (this.held.skipping()) return "paused";
    if (pass.opts.hold?.()) return "held";
    return this.room(pass) ? "idle" : "max_turns";
  }

  /** The oldest queued message whose instance is free (ADR 0049). */
  private claim(): Message | null {
    // A server stop cut off their last attempt, so no turn's end settled their
    // tasks; `claimNext` fails the ones outside a task.
    for (const m of this.deps.queue.exhausted()) {
      const error = m.lastError ?? "max attempts reached";
      this.deps.failTaskRun.execute(
        new FailTaskRunCommand(m, "released", error),
      );
    }
    return this.deps.queue.claimNext(null, {
      instantiated: this.deps.instantiated?.() ?? [],
      taskLimits: this.deps.taskLimits?.() ?? {},
      except: this.held.except(),
    });
  }

  private async dispatch(message: Message): Promise<TurnOutcome | "paused"> {
    const agent = this.deps.agents(message.to);
    if (!agent) return this.refuse(message, `unknown agent '${message.to}'`);

    let spec: AgentSpec;
    try {
      spec = agent.load();
    } catch (err) {
      return this.releaseBroken(message, agent, errorMessage(err));
    }

    const check = await this.decide(message, spec);
    if (check.rule === RULES_ERROR) return this.holdForRules(message);
    this.held.rulesLoaded(message.to);
    // As "start run" found it: the human may cancel it while that write waits.
    const current =
      check.decision === "allow"
        ? await this.write("start run", () =>
            this.deps.startTurn.execute(new StartTurnCommand(message)),
          )
        : null;
    this.announceStart(agent, message);
    if (check.decision !== "allow") return this.deny(message, spec.id, check);
    if (current && current.status !== "claimed") {
      const error = current.lastError ?? CANCELLED;
      return this.finished(message, { status: "cancelled", error });
    }

    const runner = this.deps.runners[spec.runner];
    if (!runner) return this.refuse(message, `no runner '${spec.runner}'`);
    return this.deliver(message, agent, runner);
  }

  private decide(message: Message, spec: AgentSpec): Promise<GateResult> {
    return this.deps.gate.decide({
      agent: spec.id,
      action: { kind: "turn" },
      spec,
      thread: this.deps.getThreadContext.execute(
        new GetThreadContextQuery(message),
      ),
      // A task that spent its budget runs no more turns (ADR 0067).
      ...(overBudget(
        this.deps.findThreadTask.execute(
          new FindThreadTaskQuery(message.thread),
        ),
      ) && {
        task: { overBudget: true },
      }),
      ...(message.team && { team: message.team }),
    });
  }

  private announceStart(agent: AgentFolderReader, message: Message): void {
    this.deps.events?.publish({
      type: "turn_started",
      agent: agent.id,
      message,
    });
  }

  /** A message no turn can be run for. */
  private async refuse(message: Message, error: string): Promise<TurnOutcome> {
    await this.write("fail message", () =>
      this.deps.queue.fail(message.id, error),
    );
    return this.finished(message, { status: "failed", error });
  }

  /** A broken agent.md may be fixed before the next attempt. */
  private async releaseBroken(
    message: Message,
    agent: AgentFolderReader,
    error: string,
  ): Promise<TurnOutcome> {
    this.announceStart(agent, message);
    // Cancelled, not released, when the human cancelled it during the wait.
    const result = await this.write("release message", () =>
      this.deps.releaseTurn.execute(new ReleaseTurnCommand(message, error)),
    );
    return this.finished(message, result);
  }

  /** Not the message's fault: keep it queued, attempts unchanged. */
  private async holdForRules(message: Message): Promise<"paused"> {
    this.held.rulesFailed(message.to);
    await this.write("unclaim message", () =>
      this.deps.unclaimTurn.execute(new UnclaimTurnCommand(message.id)),
    );
    return "paused";
  }

  private async deny(
    message: Message,
    agent: AgentId,
    check: GateResult,
  ): Promise<TurnOutcome> {
    const error = describeDecision(check);
    await this.write("deny turn", () =>
      this.deps.denyTurn.execute(
        new DenyTurnCommand(message.id, agent, check, error),
      ),
    );
    return this.finished(message, { status: "failed", error });
  }

  private async deliver(
    message: Message,
    agent: AgentFolderReader,
    runner: AgentRunner,
  ): Promise<TurnOutcome> {
    const signal = this.deps.cancels?.start(message.id);
    this.delivering++;
    try {
      const result = await runner.deliver(message, agent, signal);
      await afterTurn(agent, message, result);
      return await this.finished(message, result);
    } finally {
      this.delivering--;
      this.deps.cancels?.done(message.id, signal);
    }
  }

  private async finished(
    message: Message,
    result: TurnResult,
  ): Promise<TurnOutcome> {
    const { status, output, error } = result;
    // Only a released turn can have timed out (ADR 0116).
    const timedOut = status === "released" && result.timedOut === true;
    if (status !== "done") {
      await this.write("settle task", () =>
        this.deps.failTaskRun.execute(
          new FailTaskRunCommand(message, status, error ?? status, timedOut),
        ),
      );
    }
    this.deps.events?.publish({
      type: "turn_finished",
      agent: message.to,
      messageId: message.id,
      status,
      ...(output !== undefined && { output }),
      ...(error !== undefined && { error }),
    });
    return {
      message,
      status,
      ...(error !== undefined && { error }),
      ...(timedOut && { timedOut: true as const }),
    };
  }
}
