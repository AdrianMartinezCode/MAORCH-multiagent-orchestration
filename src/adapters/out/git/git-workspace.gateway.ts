// The folder a task names for its Claude agent (ADR 0073). TypeScript only
// normalises here: the path becomes its repo's top, followed through
// symlinks. Whether the agent may work there is the gate's call.
import { execFileSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import { worksInFolder } from "../../../core/agent/domain/model/runner-kind.ts";
import type { TaskWorkspaceGateway } from "../../../core/task/ports/out/task-workspace.gateway.ts";

/** `~/x` from the home folder, an absolute path as is, anything else from `root`. */
export function projectPath(root: string, path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return resolve(root, path);
}

/** The path with symlinks followed, or as given when it does not exist. */
export const realPath = (path: string): string =>
  existsSync(path) ? realpathSync(path) : path;

/** The folders a task may name for this agent: its default and its `workspaces`. */
export const workspaceRoots = (spec: AgentSpec): string[] => [
  ...new Set(
    [
      ...(spec.workspace ? [spec.workspace] : []),
      ...(spec.workspaces ?? []),
    ].map(realPath),
  ),
];

/**
 * The workspace a new task for `target` gets: the named folder's repo top,
 * or none for the agent's default. An error when the folder is missing or
 * not in a repo, the agent does not work in folders, or it has no default
 * and none is named.
 */
export function taskWorkspace(
  root: string,
  target: AgentSpec,
  requested: string | undefined,
): { workspace?: string } | { error: string } {
  if (requested === undefined) {
    if (worksInFolder(target.route) && !target.workspace) {
      return {
        error: `agent '${target.id}' has no default workspace; name one of its workspaces`,
      };
    }
    return {};
  }
  if (!worksInFolder(target.route)) {
    return { error: `agent '${target.id}' does not work in a folder` };
  }
  const path = projectPath(root, requested);
  if (!existsSync(path)) return { error: `workspace ${path} does not exist` };
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: realpathSync(path),
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
    return { workspace: realpathSync(top) };
  } catch {
    return { error: `workspace ${path} is not in a git repository` };
  }
}

/** The `TaskWorkspaceGateway` port over the git on this machine. */
export class GitWorkspaceGateway implements TaskWorkspaceGateway {
  // A property of its own, so that a spread of the gateway keeps it.
  readonly taskWorkspace = taskWorkspace;
}

export const gitWorkspace = new GitWorkspaceGateway();
