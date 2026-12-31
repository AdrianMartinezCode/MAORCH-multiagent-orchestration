// `pnpm cli external add <name>` (ADR 0066, 0072): prints the token once, with
// the command that registers the server in Claude Code.
import { AddExternalCallerCommand } from "../../../../core/external-caller/commands/add-external-caller/add-external-caller.command.ts";
import type { AddExternalCallerPort } from "../../../../core/external-caller/ports/in/add-external-caller.port.ts";
import { saveToken } from "../bridge-command.ts";

/**
 * The Claude Desktop entry that starts the stdio bridge inside this WSL
 * distribution, from this checkout (ADR 0072). No shell: `--cd` sets the
 * folder and node is named by its full path, since a non-interactive WSL
 * shell does not load nvm.
 */
export function desktopEntry(
  name: string,
  port: number,
  cwd = process.cwd(),
  distro = process.env.WSL_DISTRO_NAME,
  node = process.execPath,
): { command: string; args: string[] } {
  return {
    command: "wsl.exe",
    args: [
      ...(distro ? ["-d", distro] : []),
      "--cd",
      cwd,
      "-e",
      node,
      "node_modules/tsx/dist/cli.mjs",
      "src/cli.ts",
      "mcp-stdio",
      name,
      "--port",
      String(port),
    ],
  };
}

export function addExternalCallerCli(
  addCaller: AddExternalCallerPort,
  { name, canApprove, save, port }: AddOptions,
  out: (line: string) => void,
): void {
  const { token } = addCaller.execute(
    new AddExternalCallerCommand(name, canApprove),
  );
  if (save) {
    out(`added external:${name}; its token is in ${saveToken(name, token)}`);
    out("");
    out(
      "For Claude Desktop on Windows, add this to mcpServers in claude_desktop_config.json:",
    );
    out(JSON.stringify({ agentbus: desktopEntry(name, port) }, null, 2));
    out("");
    out(
      `Agents accept its tasks with accepts_tasks_from: [external:${name}] (or "*").`,
    );
    return;
  }
  out(`added external:${name}. Its token is shown only now:`);
  out(token);
  out("");
  out("Register it in Claude Code (the server must run on this port):");
  out(
    `claude mcp add --transport http agentbus http://127.0.0.1:${port}/mcp/external --header "Authorization: Bearer ${token}"`,
  );
  out("");
  out(
    "Or, with the plugin in plugin/ (tools, skill and a live monitor), set these in the environment Claude Code starts with:",
  );
  out(`AGENTBUS_URL=http://127.0.0.1:${port}`);
  out(`AGENTBUS_TOKEN=${token}`);
  out("");
  out(
    `Agents accept its tasks with accepts_tasks_from: [external:${name}] (or "*").`,
  );
}

type AddOptions = {
  name: string;
  canApprove: boolean;
  save: boolean;
  port: number;
};
