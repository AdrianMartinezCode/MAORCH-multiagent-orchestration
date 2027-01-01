import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { listTeamsCli } from "../adapters/in/cli/agent/list-teams.cli.ts";
import { mcpStdio } from "../adapters/in/cli/bridge-command.ts";
import { UsageError } from "../adapters/in/cli/commands.ts";
import { external } from "../adapters/in/cli/external-caller/external-caller.commands.ts";
import { gate } from "../adapters/in/cli/gate/gate.commands.ts";
import { gateErrorResponse } from "../adapters/in/cli/gate/gate-error.response.ts";
import {
  cancel,
  log,
  send,
} from "../adapters/in/cli/message/message.commands.ts";
import { listModelsCli } from "../adapters/in/cli/model/list-models.cli.ts";
import { waitNoticesCommand } from "../adapters/in/cli/subscription/notices-command.ts";
import { worktreesReport } from "../adapters/in/cli/worktree/get-last-sweep.cli.ts";
import { worktreesPlan } from "../adapters/in/cli/worktree/plan-worktree-sweep.cli.ts";
import { worktreesRestore } from "../adapters/in/cli/worktree/restore-swept-branch.cli.ts";
import { worktreesPrune } from "../adapters/in/cli/worktree/sweep-worktrees.cli.ts";
import { gitWorkspace } from "../adapters/out/git/git-workspace.gateway.ts";
import { defaultWorktreesDir } from "../adapters/out/git/worktrees-dir.ts";
import { EventBus } from "../adapters/out/memory/event-bus.ts";
import type { TraceLimits } from "../adapters/out/sqlite/sqlite-gate-trace.repository.ts";
import {
  openReadOnlyStore,
  SqliteStore,
} from "../adapters/out/sqlite/sqlite-store.ts";
import { PrologEngine } from "../adapters/out/swipl/engine.ts";
import { lockDatabase } from "../adapters/out/system/server-lock.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import { corePluginRoot } from "../core/plugin/domain/model/plugin-root.ts";
import { adapterRegistry } from "../features/adapter-registry.ts";
import type { FeatureDeps } from "../features/feature-deps.ts";
import { dryRunCommand } from "../features/feedback/adapters/in/cli/dry-run.cli.ts";
import { ClaudeReactionReaderGateway } from "../features/feedback/adapters/out/claude/claude-reaction-reader.gateway.ts";
import { InvalidReactionSettingsError } from "../features/feedback/domain/errors/invalid-reaction-settings.error.ts";
import { ListLoadableRootsQuery } from "../features/plugins/queries/list-loadable-roots/list-loadable-roots.query.ts";
import { approvalModule } from "./approval.module.ts";
import { entityDeps, prologDeps, startExplainer } from "./deps.ts";
import { type CancellingModule, cancellingModule } from "./engine.module.ts";
import {
  type ExternalCallerModule,
  externalCallerModule,
} from "./external-caller.module.ts";
import { featureUseCases } from "./features.ts";
import { feedbackDryRunModule } from "./feedback-dry-run.module.ts";
import { gateModule, gateQueriesModule } from "./gate.module.ts";
import {
  messageEntries,
  messageModule,
  threadReadsModule,
} from "./message.module.ts";
import { modelCatalogOf, modelModule } from "./model.module.ts";
import { pluginRootModule, registryFileFor } from "./plugin-root.module.ts";
import { type QuestionModule, questionModule } from "./question.module.ts";
import { readsModule } from "./reads.module.ts";
import {
  DEFAULT_PARALLEL,
  DEFAULT_PORT,
  run,
  type ServerContext,
  serve,
  systemClock,
  systemIds,
} from "./run.ts";
import { subscriptionModule } from "./subscription.module.ts";
import { taskModule } from "./task.module.ts";
import {
  type TaskLifecycleModule,
  taskLifecycleModule,
  taskReadsModule,
} from "./task-lifecycle.module.ts";
import { workflowModule } from "./workflow.module.ts";
import {
  keptAfterTimeoutModule,
  sweepReportModule,
  worktreeSweepModule,
} from "./worktree.module.ts";

/** The features' command lines, each on its own line; empty when none. */
function featureUsage() {
  return [...adapterRegistry.cli.values()]
    .map((c) => `\n  ${c.usage}`)
    .join("");
}

/** The usage text; a function, so the registry is read on use, not at load (ADR 0130). */
export function usage(): string {
  return `usage: pnpm cli <command> [options]

commands:
  send <agent|team:id> "<body>" [--thread <id>]
                                          enqueue a message from the human (team: its lead gets it)
  run [--once] [--parallel <n>]           run agent turns (--once: until idle)
  log [--thread <id>] [--limit <n>]       show messages and gate decisions
  serve [--port <n>] [--parallel <n>]     agent loop + local web server (default port 7777)
        [--url-file <path>]               also write the page URL (with its token) to a file
        [--no-auth]                       no token for the page and API from this machine
        [--claude-bin <path>]             run Claude agents with another binary (page demos)
        [--worktrees <dir>]               where Claude agents' worktrees go (default data/worktrees)
        [--sweep-worktrees]               sweep worktrees at start and hourly: removes worktrees and
                                          branches, pushes and opens draft pull requests
  models                                  providers, models, chains, routers and what each agent uses
  teams [--json]                          teams (lead, members), broken team files, agents in no team${featureUsage()}
  gate explain <agent> '<term>'           evaluate an action against the current rules, read-only
       [--fact <f>]… [--json]             (--fact: a decision fact such as tainted or thread_hops(3))
  gate trace <decision-id> [--json]       the stored proof of a gate decision, as layers and a tree
  cancel <thread>                         stop a thread: its queued and running messages never commit
  external add|list|remove [<name>]       outside Claude sessions that hand agents tasks
           [--port <n>] [--save]          (add prints the token and the claude mcp add command;
                                          --save writes it to data/externals/<name>.token instead)
  external grant|revoke <name>            let it approve and reject actions in its own tasks
           [add ... --can-approve]        (or grant it while adding)
  external trust-answers|untrust-answers <name>
                                          let its relayed answers to questions reach the agent at
                                          once, with no Confirm on the page (ADR 0146)
  external hook <name> [--port <n>]       print the Stop hook that wakes a Claude session on
                                          notices of what it follows (for ~/.claude/settings.json)
  wait-notices <name> [--port <n>]        that hook's command: wait for this session's notices,
                                          print them to stderr and exit 2 (reads the hook's stdin)
  mcp-stdio <name> [--port <n>]           the task tools over stdio as external:<name>, for
                                          Claude Desktop (reads data/externals/<name>.token)
  worktrees [--json]                      what the worktree and branch sweep would do now
  worktrees --prune                       run one sweep now (refuses while the server runs)
  worktrees --report                      print what the last sweep did
  worktrees --restore <name>              put back a branch a sweep removed (kept 30 days)

options:
  --db <path>       SQLite file (default data/agents.db)
  --agents <dir>    agent folders (default agents/)
  --parallel <n>    turns running at once, never two of one instance (default 4)
  --stall-minutes <n>
                    for run and serve: a task whose message waits unclaimed or runs without
                    progress this long is resumed once, then failed (default 20, 0 = off)
  --trace-max-mb <n>, --trace-max-days <n>
                    how much of the gate's decision traces to keep, by size or age,
                    whichever is reached first (default 200 MB, 30 days; audit rows stay)
  --models <path>   models, chains and routers (default config/models.json)
  --memory <dir>    for run, serve and memory: where agents' notes live (default data/memory)
  --since <time>    for evals scorecard: only tasks created since an ISO date or Nd (7d = a week)
  --suite <s>, --trials <k>, --budget <usd>
                    for evals run: regression (default), capability or holdout; trials per case
                    instead of each case's own; the most the run may spend (default 5)
  --rubric <r>      for evals calibration: only that rubric's judges`;
}

export type MainIO = {
  out: (line: string) => void;
  err: (line: string) => void;
};

const defaultIO: MainIO = {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
};

/** Parses `argv` (without node and script), runs the command, returns the exit code. */
export async function main(
  argv: string[],
  io: MainIO = defaultIO,
): Promise<number> {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (e) {
    io.err(`${(e as Error).message}\n\n${usage()}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (values.help || !command) {
    // `<feature command> --help` shows that command's own usage.
    const own = command ? adapterRegistry.cli.get(command) : undefined;
    io.out(own ? `usage: pnpm cli ${own.usage.trim()}` : usage());
    return values.help ? 0 : 2;
  }

  // The stdio bridge talks to a running server, never to the database.
  if (command === "mcp-stdio") {
    const [name] = rest;
    if (!name || rest.length > 1) {
      io.err(`error: mcp-stdio needs <name>\n\n${usage()}`);
      return 2;
    }
    let port: number;
    try {
      port = toPort(values.port);
    } catch (e) {
      io.err(`error: ${(e as Error).message}\n\n${usage()}`);
      return 2;
    }
    try {
      await mcpStdio(name, port);
      return 0;
    } catch (e) {
      io.err(`error: ${(e as Error).message}`);
      return 1;
    }
  }

  // The Stop hook's waiter also talks only to the server (ADR 0118).
  if (command === "wait-notices") {
    const [name] = rest;
    if (!name || rest.length > 1) {
      io.err(`error: wait-notices needs <name>\n\n${usage()}`);
      return 2;
    }
    let port: number;
    try {
      port = toPort(values.port);
    } catch (e) {
      io.err(`error: ${(e as Error).message}\n\n${usage()}`);
      return 2;
    }
    return waitNoticesCommand(name, port, {
      err: (text) => process.stderr.write(`${text}\n`),
    });
  }

  // The reaction dry run reads the database read only, with no migration, so
  // it opens no store (ADR 0172).
  if (
    command === "feedback" &&
    rest[0] === "reactions" &&
    rest[1] === "dry-run"
  ) {
    try {
      await dryRunCommand(rest.slice(2), {
        model: values.model,
        out: io.out,
        open: () =>
          feedbackDryRunModule(values.db, new ClaudeReactionReaderGateway()),
      });
      return 0;
    } catch (e) {
      const help = e instanceof UsageError ? `\n\n${usage()}` : "";
      io.err(`error: ${(e as Error).message}${help}`);
      return e instanceof UsageError ? 2 : 1;
    }
  }

  // The sweep only reads the database, so it opens no store and migrates nothing.
  if (command === "worktrees") return worktreesCommand(values, io);

  let limits: TraceLimits;
  try {
    limits = traceLimits(values["trace-max-mb"], values["trace-max-days"]);
  } catch (e) {
    io.err(`error: ${(e as Error).message}\n\n${usage()}`);
    return 2;
  }
  const store = new SqliteStore(values.db, limits);
  // No listeners here: a command's events reach nobody.
  const events = new EventBus();
  const reads = readsModule(store);
  const message = messageModule({
    store,
    reads,
    events,
    clock: systemClock,
    ids: systemIds,
  });
  const externalCallers = externalCallerModule({
    store,
    clock: systemClock,
    ids: systemIds,
  });
  const question = questionModule({
    store,
    reads,
    events,
    clock: systemClock,
    message,
    externalCallers,
  });
  const lifecycle = taskLifecycleModule({
    store,
    reads,
    events,
    clock: systemClock,
    message,
  });
  const tasks = {
    ...lifecycle,
    ...question,
    ...cancellingModule({ ...lifecycle, store, events }),
  };
  const approvals = approvalModule({
    store,
    reads,
    events,
    clock: systemClock,
    ids: systemIds,
    message,
    externalCallers,
  });
  const entities = entitiesOf(values.agents, values.db, io, values.memory);
  // What starts a task (the gate, the real createTask) is built on first use.
  let started: Promise<StartedTasks> | undefined;
  const startTasks = (): Promise<StartedTasks> => {
    started ??= taskDeps(
      {
        store,
        tasks,
        approvals,
        externalCallers,
        entities,
        features: ctx.features,
      },
      values.db,
    );
    return started;
  };
  const ctx: ServerContext = {
    store,
    tasks,
    approvals,
    db: values.db,
    ...entities,
    features: featureUseCases({
      store,
      ...entities,
      clock: systemClock,
      ids: systemIds,
      findTaskChain: tasks.findTaskChain,
      listSubtasks: tasks.listSubtasks,
      listTaskEventsOfType: tasks.listTaskEventsOfType,
      findThreadTask: tasks.findThreadTask,
      listRecentTasks: tasks.listRecentTasks,
      recordTaskEvent: tasks.recordTaskEvent,
      listTasks: tasks.listTasks,
      applyTaskChanges: tasks.applyTaskChanges,
      announceEndedThreads: tasks.announceEndedThreads,
      getTask: tasks.getTask,
      createTask: {
        execute: async (command) =>
          (await startTasks()).tasks.createTask.execute(command),
      },
      chargeTask: tasks.chargeTask,
      listLatestTaskEvents: tasks.listLatestTaskEvents,
      listPendingApprovals: approvals.listPending,
      grantApproval: approvals.grant,
      listRejectedApprovals: approvals.listRejected,
      pluginsFile: registryFileFor(values.db),
      cancelTask: {
        execute: async (command) =>
          (await startTasks()).tasks.cancelTask.execute(command),
      },
      waitForTask: {
        execute: async (query) =>
          (await startTasks()).tasks.waitForTask.execute(query),
      },
      sendMessage: tasks.sendMessage,
      gate: {
        decide: async (input) => (await startTasks()).gate.decide(input),
      },
      worktreesDir: values.worktrees,
    }),
    workflowViews: workflowModule({
      store,
      workflows: entities.workflows,
      agentsDir: entities.agentsDir,
      listSubtasks: tasks.listSubtasks,
    }),
    out: io.out,
    // Only the server repairs old steps (strip and VACUUM), once it holds the
    // lock (`start` in run.ts); a CLI command must never.
    ...(command === "serve" && {
      repair: () => store.repairSteps(io.err),
    }),
  };
  try {
    switch (command) {
      case "send": {
        const [agent, body] = rest;
        if (!agent || body === undefined || rest.length > 2) {
          throw new UsageError('send needs <agent> "<body>"');
        }
        const { postHumanMessage } = messageEntries({
          message,
          store,
          ...entities,
          events,
          ids: systemIds,
        });
        send(
          postHumanMessage,
          {
            to: agent,
            body,
            ...(values.thread !== undefined && { thread: values.thread }),
          },
          io.out,
        );
        break;
      }
      case "run":
        await run(ctx, {
          once: values.once,
          parallel: toParallel(values.parallel),
          ...(values["stall-minutes"] !== undefined && {
            stallMinutes: toStallMinutes(values["stall-minutes"]),
          }),
          ...(values.models !== undefined && { modelsConfig: values.models }),
          ...(values.memory !== undefined && { memoryDir: values.memory }),
        });
        break;
      case "serve":
        await serve(ctx, {
          port: toPort(values.port),
          parallel: toParallel(values.parallel),
          ...(values["stall-minutes"] !== undefined && {
            stallMinutes: toStallMinutes(values["stall-minutes"]),
          }),
          ...(values["url-file"] !== undefined && {
            urlFile: values["url-file"],
          }),
          ...(values["no-auth"] && { noAuth: true }),
          ...(values["claude-bin"] !== undefined && {
            // The runner spawns it from the agent's worktree.
            claudeBin: resolve(values["claude-bin"]),
          }),
          ...(values.worktrees !== undefined && {
            worktreesDir: values.worktrees,
          }),
          ...(values.memory !== undefined && { memoryDir: values.memory }),
          ...(values.models !== undefined && { modelsConfig: values.models }),
          ...(values["sweep-worktrees"] && { sweepWorktrees: true }),
        });
        break;
      case "models":
        // Built with no plugin roots: this command lists core's agents alone.
        listModelsCli({
          ...modelModule({
            catalog: modelCatalogOf(values.models, systemClock),
          }),
          agents: entityDeps(ctx.agentsDir, []).agents,
          out: ctx.out,
        });
        break;
      case "teams":
        // Built with no plugin roots: this command shows core's alone.
        listTeamsCli(
          { agents: entityDeps(ctx.agentsDir, []).agents, out: ctx.out },
          values.json,
        );
        break;
      case "gate":
        await gate(
          {
            out: ctx.out,
            ...gateQueriesModule({ store, clock: systemClock, engine: null }),
            // The registry's plugins too, so `gate explain audio.mixer …` works (E6).
            explainAction: () =>
              startExplainer(
                values.agents,
                undefined,
                entities.listLoadableRoots.execute(
                  new ListLoadableRootsQuery(),
                ),
              ),
          },
          rest,
          { json: values.json, facts: values.fact ?? [] },
        );
        break;
      case "log":
        log(
          gateQueriesModule({ store, clock: systemClock, engine: null })
            .listLog,
          {
            ...(values.thread !== undefined && { thread: values.thread }),
            ...(values.limit !== undefined && { limit: toLimit(values.limit) }),
          },
          io.out,
        );
        break;
      case "cancel": {
        const [thread] = rest;
        if (!thread || rest.length > 1) {
          throw new UsageError("cancel needs <thread>");
        }
        cancel(ctx.tasks.cancelThread, thread, ctx.out);
        break;
      }
      case "external": {
        const [action, name] = rest;
        if (!action || rest.length > 2) {
          throw new UsageError(
            "external needs add|list|remove|grant|revoke|hook [<name>]",
          );
        }
        external(
          { externalCallers, out: io.out },
          action,
          name,
          toPort(values.port),
          values.save,
          values["can-approve"],
        );
        break;
      }
      default: {
        // A feature's command (ADR 0128).
        const feature = adapterRegistry.cli.get(command);
        if (!feature) throw new UsageError(`unknown command '${command}'`);
        const code = await feature.run(
          {
            ...ctx,
            json: values.json,
            // --fact is the gate command's, a list; features read single flags.
            flags: { ...values, fact: undefined },
            err: io.err,
            taskDeps: startTasks,
          },
          rest,
        );
        return code ?? 0;
      }
    }
    return 0;
  } catch (e) {
    // A value `feedback reactions` refuses is a wrong argument like any other.
    const usageError =
      e instanceof UsageError || e instanceof InvalidReactionSettingsError;
    const help = usageError ? `\n\n${usage()}` : "";
    const { message } = gateErrorResponse(e) ?? (e as Error);
    io.err(`error: ${message}${help}`);
    return usageError ? 2 : 1;
  } finally {
    store.close();
  }
}

/**
 * `worktrees`: the dry run, `--prune` (one sweep), `--report` (the last one) or
 * `--restore` (a branch a sweep removed). The database is read only.
 */
async function worktreesCommand(
  values: ReturnType<typeof parse>["values"],
  io: MainIO,
): Promise<number> {
  const { restore } = values;
  const asked = [values.prune, values.report, restore !== undefined];
  if (asked.filter(Boolean).length > 1) {
    io.err(
      `error: worktrees takes only one of --prune, --report and --restore\n\n${usage()}`,
    );
    return 2;
  }
  const dataDir = dirname(values.db);
  let release = () => {};
  let store: ReturnType<typeof openReadOnlyStore> | undefined;
  try {
    if (values.report) {
      await worktreesReport(sweepReportModule(dataDir).getLastSweep, io.out);
      return 0;
    }
    // A sweep changes things: never beside a server, which may run its own.
    if (values.prune) release = lockDatabase(values.db).release;
    store = openReadOnlyStore(values.db);
    const threadReads = threadReadsModule(store);
    const entities = entitiesOf(values.agents, values.db, io, values.memory);
    const taskReads = taskReadsModule(store.tasks);
    const ctx = {
      ...worktreeSweepModule({
        ...taskReads,
        ...keptAfterTimeoutModule(taskReads),
        ...threadReads,
        listSpecs: entities.agents.listSpecs,
        worktreesDir:
          values.worktrees ?? defaultWorktreesDir(entities.agentsDir),
        dataDir,
        clock: systemClock,
      }),
      out: io.out,
    };
    if (restore !== undefined) {
      return (await worktreesRestore(ctx, restore)) ? 0 : 1;
    }
    if (values.prune) await worktreesPrune(ctx);
    else await worktreesPlan(ctx, { json: values.json });
    return 0;
  } catch (e) {
    io.err(`error: ${(e as Error).message}`);
    return 1;
  } finally {
    store?.close();
    release();
  }
}

/**
 * The agents, teams and workflows of `agentsDir` and the registry's plugins too, read when a
 * command asks, so `send audio.mixer` works as it does on the server (ADR 0154).
 * An unreadable registry loads no plugins and warns once, so core still works,
 * as on the server.
 */
function entitiesOf(
  agentsDir: string,
  db: string,
  io: MainIO,
  memoryDir?: string,
) {
  let registryWarning = "";
  const { listLoadableRoots } = pluginRootModule({
    file: registryFileFor(db),
    serverRoot: corePluginRoot(agentsDir).serverRoot,
  });
  const roots = () => {
    try {
      return listLoadableRoots.execute(new ListLoadableRootsQuery());
    } catch (err) {
      const message = (err as Error).message;
      if (message !== registryWarning) io.err(message);
      registryWarning = message;
      return [];
    }
  };
  // The one instance, which the features are given too.
  return { ...entityDeps(agentsDir, roots, memoryDir), listLoadableRoots };
}

/** What the first command that starts work builds: the features' deps and the gate. */
type StartedTasks = FeatureDeps & { gate: ActionPolicy };

/**
 * The task service and the gate of `db` and its registered plugins, for a command
 * that starts tasks. The tasks run in a `serve` on the same database.
 */
async function taskDeps(
  {
    store,
    tasks,
    approvals,
    externalCallers,
    entities,
    features,
  }: Pick<ServerContext, "store" | "features"> & {
    approvals: FeatureDeps["approvals"];
    externalCallers: ExternalCallerModule;
    tasks: TaskLifecycleModule & QuestionModule & CancellingModule;
    entities: ReturnType<typeof entitiesOf>;
  },
  db: string,
): Promise<StartedTasks> {
  const { agentsDir } = entities;
  const { serverRoot } = entities.projectRoot;
  // Throws on an unreadable registry: no task starts without its plugins' rules.
  const plugins = entities.listLoadableRoots.execute(
    new ListLoadableRootsQuery(),
  );
  const { gate } = prologDeps({
    engine: await PrologEngine.start(),
    rulesDir: join(serverRoot, "rules"),
    agentsDir,
    plugins,
    granted: (agent, key) => store.approvals.grantFor(agent, key) !== null,
  });
  // No listeners here, as above.
  const taskUseCases = taskModule({
    lifecycle: tasks,
    store,
    ...gateModule({ gate, store }),
    listAgents: entities.agents.list,
    resolveTaskTarget: entities.agents.resolveTaskTarget,
    findAgent: entities.agents.find,
    projectRoot: entities.projectRoot,
    workspace: gitWorkspace,
    clock: systemClock,
    ids: systemIds,
    events: new EventBus(),
  });
  return {
    features,
    approvals,
    workflowViews: workflowModule({
      store,
      workflows: entities.workflows,
      agentsDir: entities.agentsDir,
      listSubtasks: tasks.listSubtasks,
    }),
    subscriptions: subscriptionModule({
      findTaskChain: tasks.findTaskChain,
      store,
      clock: systemClock,
      checkAgentExists: entities.agents.exists,
      createTask: taskUseCases.createTask,
      getLatestCursor: taskUseCases.getLatestCursor,
      listTasks: taskUseCases.listTasks,
      listPendingApprovals: approvals.listPending,
      listPendingQuestions: tasks.listPendingQuestions,
    }),
    authenticateExternalCaller: externalCallers.authenticate,
    ...entities,
    tasks: {
      ...taskUseCases,
      cancelThread: tasks.cancelThread,
      stopTask: tasks.stopTask,
      answerQuestion: tasks.answerQuestion,
      confirmAnswer: tasks.confirmAnswer,
      relayAnswer: tasks.relayAnswer,
      listPendingQuestions: tasks.listPendingQuestions,
    },
    clock: systemClock,
    gate,
  };
}

export function parse(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      db: { type: "string", default: "data/agents.db" },
      agents: { type: "string", default: "agents" },
      thread: { type: "string" },
      limit: { type: "string" },
      port: { type: "string" },
      parallel: { type: "string" },
      "stall-minutes": { type: "string" },
      "trace-max-mb": { type: "string" },
      "trace-max-days": { type: "string" },
      "url-file": { type: "string" },
      "claude-bin": { type: "string" },
      worktrees: { type: "string" },
      "sweep-worktrees": { type: "boolean", default: false },
      report: { type: "boolean", default: false },
      restore: { type: "string" },
      memory: { type: "string" },
      since: { type: "string" },
      stale: { type: "boolean", default: false },
      suite: { type: "string" },
      trials: { type: "string" },
      budget: { type: "string" },
      rubric: { type: "string" },
      target: { type: "string" },
      kind: { type: "string" },
      expected: { type: "string" },
      status: { type: "string" },
      task: { type: "string", multiple: true },
      agent: { type: "string" },
      state: { type: "string" },
      trial: { type: "boolean", default: false },
      "max-running": { type: "string" },
      "max-items": { type: "string" },
      "daily-usd": { type: "string" },
      "task-usd": { type: "string" },
      "dry-run": { type: "boolean", default: false },
      only: { type: "string", multiple: true },
      skip: { type: "string", multiple: true },
      projects: { type: "boolean", default: false },
      all: { type: "boolean", default: false },
      claude: { type: "boolean", default: false },
      models: { type: "string" },
      model: { type: "string" },
      reason: { type: "string" },
      id: { type: "string" },
      json: { type: "boolean", default: false },
      fact: { type: "string", multiple: true },
      workspace: { type: "string", multiple: true },
      force: { type: "boolean", default: false },
      once: { type: "boolean", default: false },
      prune: { type: "boolean", default: false },
      save: { type: "boolean", default: false },
      "can-approve": { type: "boolean", default: false },
      "no-auth": { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
}

function toLimit(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new UsageError(`--limit must be a positive integer, got '${raw}'`);
  }
  return n;
}

function toParallel(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PARALLEL;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 64) {
    throw new UsageError(`--parallel must be 1-64, got '${raw}'`);
  }
  return n;
}

function toStallMinutes(raw: string): number {
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isInteger(n) || n < 0 || n > 1440) {
    throw new UsageError(`--stall-minutes must be 0-1440, got '${raw}'`);
  }
  return n;
}

/** How much of the gate's traces to keep: `--trace-max-mb` (default 200) and `--trace-max-days` (default 30). */
function traceLimits(
  mb: string | undefined,
  days: string | undefined,
): TraceLimits {
  const positive = (flag: string, raw: string): number => {
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n) || n <= 0) {
      throw new UsageError(`--${flag} must be a positive number, got '${raw}'`);
    }
    return n;
  };
  return {
    ...(mb !== undefined && {
      traceMaxBytes: Math.floor(positive("trace-max-mb", mb) * 1024 * 1024),
    }),
    ...(days !== undefined && {
      traceMaxDays: positive("trace-max-days", days),
    }),
  };
}

function toPort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new UsageError(`--port must be 1-65535, got '${raw}'`);
  }
  return n;
}
