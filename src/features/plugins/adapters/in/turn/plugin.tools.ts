// The plugin tools of an agent with `manages_plugins: true` (ADR 0160): the
// reads are allowed and `register_plugin` asks at the gate, unless this task's
// approved `land_plugin` landed the same checkout (ADR 0161). There is no tool to
// unregister or to trust, and `register_plugin` takes only the task's workspace,
// so a worktree is never registered. They ask the same use cases as the outside
// tools.
import { resolve } from "node:path";
import type { ChainContext } from "../../../../../core/engine/tool-call/interceptor.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import { pluginMarks } from "../../../../../core/task/domain/model/task-event.ts";
import type { FeatureAction, FeatureTool } from "../../../../types.ts";
import { LandPluginCommand } from "../../../commands/land-plugin/land-plugin.command.ts";
import { RegisterPluginCommand } from "../../../commands/register-plugin/register-plugin.command.ts";
import type { LandArgs } from "../../../domain/model/landing.ts";
import { managesPlugins } from "../../../domain/model/manages-plugins.ts";
import { FindLandingQuery } from "../../../queries/find-landing/find-landing.query.ts";
import { GetPluginFormatQuery } from "../../../queries/get-plugin-format/get-plugin-format.query.ts";
import { ListRegisteredPluginsQuery } from "../../../queries/list-registered-plugins/list-registered-plugins.query.ts";
import { ValidatePluginQuery } from "../../../queries/validate-plugin/validate-plugin.query.ts";
import {
  absolute,
  requireRegistry,
  scaffoldQuery,
  text,
  validateTarget,
} from "../mcp/plugin.args.ts";
import {
  LIST_PLUGINS_SPEC,
  PLUGIN_FORMAT_SPEC,
  SCAFFOLD_PLUGIN_SPEC,
  VALIDATE_PLUGIN_SPEC,
} from "../mcp/specs.ts";

/** One call of a plugin tool. */
export type PluginAction = {
  kind: "plugins";
  op:
    | "plugin_format"
    | "scaffold_plugin"
    | "validate_plugin"
    | "list_plugins"
    | "register_plugin"
    | "land_plugin";
  args: Record<string, unknown>;
};

const asFeature = (a: PluginAction) => a as unknown as FeatureAction;
const asPlugin = (a: FeatureAction) => a as unknown as PluginAction;

const REGISTER_PLUGIN_SPEC = {
  description:
    "Adds this task's workspace repo to the server, so its plugin's agents appear in list_agents. It waits for the human's approval, except for a workspace your own approved land_plugin landed in this task: that one registers without a second ask. It takes only the workspace of your task, not a worktree, and it is added untrusted: no tool pins its agent.ts code. Use it once validate_plugin shows no errors.",
  inputSchema: {
    type: "object",
    properties: {
      repo: {
        type: "string",
        description: "Absolute path of the task's workspace repo",
      },
    },
    required: ["repo"],
  },
};

const LAND_PLUGIN_SPEC = {
  description:
    "Lands your task branch's commit of the .agentbus/ folder in the task's workspace by fast-forward, after the human's approval, which names the workspace, the branch and the commit and says that approving it also lets you register the plugin. It lands only plain files below .agentbus/: it refuses any other path, agent.ts, events.json, .pl files, links and submodules, a dirty or untracked checkout, a checkout that is not on the branch you name, and a commit that is not a fast-forward. Nothing is pushed.",
  inputSchema: {
    type: "object",
    properties: {
      branch: {
        type: "string",
        description:
          "The branch the workspace has checked out, the one to fast-forward (such as main)",
      },
    },
    required: ["branch"],
  },
};

/** Shown with the land approval: it is the human's one check before the plugin is live (ADR 0161). */
const LAND_APPROVAL_NOTE =
  "Approving this lands the commit and also registers the plugin: register_plugin for this checkout then needs no second approval.";

const specs = [
  PLUGIN_FORMAT_SPEC,
  SCAFFOLD_PLUGIN_SPEC,
  VALIDATE_PLUGIN_SPEC,
  { name: "register_plugin", ...REGISTER_PLUGIN_SPEC },
  { name: "land_plugin", ...LAND_PLUGIN_SPEC },
  LIST_PLUGINS_SPEC,
];

function toPluginAction(
  name: PluginAction["op"],
  args: Record<string, unknown>,
): { action: FeatureAction } | { error: string } {
  try {
    if (name === "register_plugin") absolute(args, "repo");
    if (name === "land_plugin") text(args, "branch");
  } catch (e) {
    return { error: (e as Error).message };
  }
  return { action: asFeature({ kind: "plugins", op: name, args }) };
}

/** The land action's arguments: checkout, branch and commit, or why not. */
function findLanding(
  args: Record<string, unknown>,
  ctx: ChainContext,
): LandArgs | { error: string } {
  try {
    return ctx.features.plugins.findLanding.execute(
      new FindLandingQuery(
        ctx.agentId,
        ctx.thread.id,
        String(args.branch),
        ctx.task?.workspace,
      ),
    );
  } catch (e) {
    if (e instanceof RefusedError) return { error: e.message };
    throw e;
  }
}

function run(a: PluginAction, ctx: ChainContext): unknown {
  const { plugins } = ctx.features;
  switch (a.op) {
    case "plugin_format":
      return plugins.getPluginFormat.execute(new GetPluginFormatQuery());
    case "scaffold_plugin":
      return plugins.scaffoldPlugin.execute(scaffoldQuery(a.args));
    case "validate_plugin": {
      const target = validateTarget(a.args);
      return requireRegistry(plugins).validatePlugin.execute(
        new ValidatePluginQuery(target),
      );
    }
    case "list_plugins":
      return {
        plugins: requireRegistry(plugins).listRegisteredPlugins.execute(
          new ListRegisteredPluginsQuery(),
        ),
      };
    case "land_plugin": {
      // The record on the task lets the same task register this checkout
      // without a second ask (ADR 0161).
      const { checkout, branch, sha } = a.args as LandArgs;
      return plugins.landPlugin.execute(
        new LandPluginCommand(
          ctx.agentId,
          ctx.thread.id,
          checkout,
          branch,
          sha,
          ctx.task?.id,
        ),
      );
    }
    case "register_plugin": {
      const plugin = requireRegistry(plugins).registerPlugin.execute(
        new RegisterPluginCommand(String(a.args.repo), undefined, ctx.task?.id),
      );
      return {
        plugin,
        next: `list_plugins shows ${plugin.id}; its agents are ${plugin.id}.<name>. Code (agent.ts) stays off until the human runs: pnpm cli plugins trust ${plugin.id}`,
      };
    }
  }
}

export const PLUGINS_TOOLS: FeatureTool[] = specs.map((t) => ({
  name: t.name,
  kind: "plugins",
  description: t.description,
  inputSchema: t.inputSchema,
  offered: managesPlugins,
  toAction: (call) =>
    toPluginAction(call.name as PluginAction["op"], call.args),
  // `plugin_read(Op)` for the reads, `register_plugin(Repo)` and
  // `land_plugin(Checkout, Branch, Sha)` for the two that ask.
  term(action) {
    const a = asPlugin(action);
    if (a.op === "register_plugin")
      return ["register_plugin", String(a.args.repo)];
    if (a.op === "land_plugin") {
      return [
        "land_plugin",
        String(a.args.checkout),
        String(a.args.branch),
        String(a.args.sha),
      ];
    }
    return ["plugin_read", a.op];
  },
  // Only the task's own workspace: a worktree path is refused here, before the gate.
  // `land_plugin` gets the checkout and the task branch's commit, so the approval names them.
  prepare(action, ctx) {
    const a = asPlugin(action);
    if (a.op === "land_plugin") {
      const landing = findLanding(a.args, ctx);
      if ("error" in landing) return landing;
      // The note is part of the approval the human reads; the gate's term and
      // the grant key do not use it.
      return {
        action: asFeature({
          ...a,
          args: { ...landing, note: LAND_APPROVAL_NOTE },
        }),
      };
    }
    if (a.op !== "register_plugin") return { action };
    const workspace = ctx.task?.workspace;
    if (workspace === undefined) {
      return {
        error:
          "register_plugin needs this task's workspace, and this task has none",
      };
    }
    if (resolve(String(a.args.repo)) !== resolve(workspace)) {
      return {
        error: `register_plugin takes only this task's workspace (${workspace}), not '${String(a.args.repo)}'`,
      };
    }
    return {
      action: asFeature({
        ...a,
        args: { ...a.args, repo: resolve(workspace) },
      }),
    };
  },
  // `register_plugin` is allowed without an ask for a checkout this task
  // landed (ADR 0161): the gate reads the landings the task recorded.
  facts(action, ctx) {
    if (asPlugin(action).op !== "register_plugin" || !ctx.task) return {};
    const { tasks } = ctx.store;
    const { landedCheckouts } = pluginMarks(
      tasks.eventsOfType(ctx.task.id, "plugin.landed"),
      tasks.eventsOfType(ctx.task.id, "plugin.registered"),
    );
    return landedCheckouts ? { landedCheckouts } : {};
  },
  execute(action, ctx) {
    try {
      return JSON.stringify(run(asPlugin(action), ctx));
    } catch (e) {
      if (e instanceof DomainError) return `error: ${e.message}`;
      throw e;
    }
  },
}));
