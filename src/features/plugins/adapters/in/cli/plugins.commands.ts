// `pnpm cli plugins ...` (ADR 0154, epic E2): the only way to trust a plugin.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { disablePluginCli } from "./disable-plugin.cli.ts";
import { enablePluginCli } from "./enable-plugin.cli.ts";
import { getPluginFormatCli } from "./get-plugin-format.cli.ts";
import { listRegisteredPluginsCli } from "./list-registered-plugins.cli.ts";
import { registerPluginCli } from "./register-plugin.cli.ts";
import { scaffoldPluginCli } from "./scaffold-plugin.cli.ts";
import { trustPluginCli } from "./trust-plugin.cli.ts";
import { unregisterPluginCli } from "./unregister-plugin.cli.ts";
import { untrustPluginCli } from "./untrust-plugin.cli.ts";
import { validatePluginCli } from "./validate-plugin.cli.ts";

const USAGE = `plugins [--json]                        projects whose agents this server loads (trust, agents, errors)
  plugins add <repo> [--workspace <dir>]  register a git repo under ~ with .agentbus/plugin.md (untrusted)
  plugins remove <id> [--force]           forget it; with open tasks it refuses, --force cancels them
  plugins enable|disable <id>             load or stop loading its agents
  plugins trust|untrust <id>              pin the hash of its agent.ts code, or forget it (CLI only)
  plugins validate <repo|id> [--json]     what loading it says, without registering
  plugins format [--json]                 how to write a plugin: layout, manifest, load errors, limits, rule catalogue
  plugins scaffold <repo> --id <id> [<agent>...]  write the starting files into <repo>/.agentbus (never overwrites)`;

const BY_ID = {
  remove: unregisterPluginCli,
  enable: enablePluginCli,
  disable: disablePluginCli,
  trust: trustPluginCli,
  untrust: untrustPluginCli,
};

const isById = (action: string): action is keyof typeof BY_ID =>
  Object.hasOwn(BY_ID, action);

export const PLUGINS_CLI: CliCommand[] = [
  {
    name: "plugins",
    usage: USAGE,
    run: (ctx, args) => {
      const [action, ...rest] = args;
      const one = (what: string): string => {
        const [id] = rest;
        if (!id || rest.length > 1) throw new UsageError(`${what} needs <id>`);
        return id;
      };
      if (action === undefined) return listRegisteredPluginsCli(ctx);
      if (isById(action)) return BY_ID[action](ctx, one(`plugins ${action}`));
      switch (action) {
        case "add": {
          const [repo] = rest;
          if (!repo || rest.length > 1) {
            throw new UsageError("plugins add needs <repo>");
          }
          return registerPluginCli(ctx, repo);
        }
        case "format":
          if (rest.length > 0)
            throw new UsageError("plugins format takes no argument");
          return getPluginFormatCli(ctx);
        case "scaffold": {
          const [repo, ...agents] = rest;
          const id = ctx.flags.id;
          if (!repo || typeof id !== "string") {
            throw new UsageError("plugins scaffold needs <repo> and --id <id>");
          }
          return scaffoldPluginCli(ctx, repo, id, agents);
        }
        case "validate":
          return validatePluginCli(ctx, one("plugins validate"));
        default:
          throw new UsageError(`unknown plugins command '${action}'`);
      }
    },
  },
];
