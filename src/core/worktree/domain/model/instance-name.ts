// The names of the folders and branches agentbus makes
// (docs/plan/worktree-sweep/spec.md).

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import { qualified } from "../../../plugin/domain/model/plugin-id.ts";
import { Task } from "../../../task/domain/model/task.ts";

/** An instance worktree or its branch, by name. */
export type InstanceName = {
  agent: AgentId;
  thread: string;
  folder: string;
  branch: string;
};

const AGENT = qualified("[A-Za-z0-9][\\w-]*");
const THREAD_PART = /^(?:task@)?[A-Za-z0-9][\w-]{0,63}$/;
const TASK_PART = "task@";
const BRANCH_PREFIX = "agent/";

/** The thread a worktree name's thread part stands for: `task@<id>` is `task:<id>`. */
export function threadOfPart(part: string): string {
  return part.startsWith(TASK_PART)
    ? `task:${part.slice(TASK_PART.length)}`
    : part;
}

/** `<agent>@<thread>`, a folder agentbus made; null for any other name. */
export function parseWorktreeFolder(folder: string): InstanceName | null {
  const at = folder.indexOf("@");
  const agent = folder.slice(0, at);
  const part = folder.slice(at + 1);
  if (at <= 0 || !AGENT.test(agent) || !THREAD_PART.test(part)) return null;
  return {
    agent,
    thread: threadOfPart(part),
    folder,
    branch: `${BRANCH_PREFIX}${folder}`,
  };
}

/** `agent/<agent>@<thread>`, a branch agentbus made; null for any other. */
export function parseAgentBranch(branch: string): InstanceName | null {
  return branch.startsWith(BRANCH_PREFIX)
    ? parseWorktreeFolder(branch.slice(BRANCH_PREFIX.length))
    : null;
}

/** Whether a branch is in the namespace agents branch in. */
export const inAgentNamespace = (branch: string) =>
  branch.startsWith(BRANCH_PREFIX);

/**
 * A branch agentbus made, by either name: `agent/<agent>@<thread>`, or a loose
 * `agent/<agent>-…` or `agent/<agent>/…` an agent made itself. Null for any
 * other, such as a static agent's own reused `agent/<agent>`, and for one that
 * names no known agent: its origin is uncertain. A loose branch has no thread;
 * its name stands in for one, so no record is found for it.
 */
export function agentbusBranch(
  branch: string,
  agents: readonly AgentId[],
): InstanceName | null {
  const instance = parseAgentBranch(branch);
  if (instance || !inAgentNamespace(branch)) return instance;
  const folder = branch.slice(BRANCH_PREFIX.length);
  if (agents.includes(folder)) return null;
  // The longest id, so that `data-curator-x` is not `data`'s.
  const agent = agents
    .filter((id) => ["-", "/"].some((s) => folder.startsWith(`${id}${s}`)))
    .sort((a, b) => b.length - a.length)[0];
  return agent === undefined
    ? null
    : { agent, thread: folder.replaceAll("/", "-"), folder, branch };
}

/** The remote branches only the sweep pushes. */
export const SWEEP_BRANCH_PREFIX = "agentbus/";

/** The remote branch the sweep pushes to: `agentbus/<task id or thread>-<sha7>`. */
export function pushBranch(thread: string, sha: string): string {
  return `${SWEEP_BRANCH_PREFIX}${Task.idOf(thread) ?? thread}-${sha.slice(0, 7)}`;
}
