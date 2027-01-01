// Response shapes the HTTP adapters build for the page and the page reads
// (ADR 0142): defined here so the page never imports an adapter.

import type { AgentId } from "../core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../core/agent/domain/model/agent-spec.ts";
import type { WorkflowRun as WorkflowRunView } from "../core/workflow/domain/model/workflow-run.ts";
import type { Approval } from "../core/approval/domain/model/approval.ts";
import type { AgentActivity } from "../core/turn/domain/model/agent-activity.ts";
import type { LiveTurn } from "../core/turn/domain/model/live-turn.ts";
import type { WorkflowKind } from "../core/workflow/domain/model/kinds/workflow-kind.ts";
import type { WorkflowStep } from "../core/workflow/domain/model/workflow-listing.ts";

/** One instance worktree of an instantiated Claude agent (ADR 0051). */
export type InstanceInfo = {
  agent: AgentId;
  thread: string;
  /** Relative to the worktrees folder. */
  folder: string;
  path: string;
  branch: string;
  /** Commits of the worktree's HEAD or branch that the workspace's checkout lacks; null if unknown. */
  ahead: number | null;
  /** Uncommitted changes in the worktree. */
  dirty: boolean;
  /** Messages to the agent in the thread that are queued or claimed. */
  pending: number;
  /** A turn of this instance runs now (a claimed message). */
  running: boolean;
  /** The agent's workspace repo, or null when the agent no longer loads. */
  workspace: string | null;
  /**
   * The thread's task failed after a turn timeout or a stall: the worktree may
   * hold the only copy of what the agent got done, so it is not pruned
   * (ADR 0116, 0117).
   */
  kept: boolean;
};

/** The body of `GET /api/agents/:id`. */
export type AgentDetails = AgentActivity & {
  id: string;
  definition:
    | {
        frontmatter: Omit<
          AgentSpec,
          "dir" | "systemPrompt" | "featureContext" | "soul" | "user"
        >;
        systemPrompt: string;
        /** `SOUL.md` and `user/USER.md` as the prompt gets them, "" when empty (ADR 0097). */
        soul: string;
        user: string;
      }
    | { error: string };
  /** Each feature's view of the agent, such as `memory` (ADR 0132). */
  [view: string]: unknown;
  rules: { facts: string[]; reaches: string[]; files: string[] };
  approvals: Approval[];
  /** The agent's running turns with their latest metrics (ADR 0053). */
  live: LiveTurn[];
  /** Instance worktrees of an instantiated Claude agent (ADR 0051), without absolute paths. */
  instances: Omit<InstanceInfo, "path" | "workspace">[];
  /** Workflows the agent reads: its own and its team's, by name (ADR 0115). */
  workflows: string[];
};

/** A team as the page shows it: no charter, no folder (ADR 0096). */
export type TeamView = {
  id: string;
  /** The plugin the team comes from (ADR 0154); absent for core's. */
  plugin?: string;
  name: string;
  description: string;
  lead: string;
  /** Every member, the lead first. */
  members: string[];
  /** Names of the workflows the team attaches that resolve (ADR 0115). */
  workflows: string[];
};

/** A workflow as the page lists it: counts, who attaches it, its own errors (ADR 0108). */
export type WorkflowRowView = {
  name: string;
  /** The plugin the workflow comes from (ADR 0158); absent for core's. */
  plugin?: string;
  owner: "shared" | "agent" | "team";
  ownerId?: string;
  description?: string;
  /** `kind:` of `WORKFLOW.md` (ADR 0122); absent when the folder fails to load. */
  kind?: WorkflowKind;
  files: number;
  subWorkflows: number;
  attachedBy: string[];
  errors: string[];
  /** Runs of the workflow, and how many are not over (ADR 0115). */
  runs: number;
  running: number;
};

/** One step of a workflow: a file at its root. */
export type WorkflowStepView = WorkflowStep;

/** `GET /api/workflows`. */
export type WorkflowListingView = {
  workflows: WorkflowRowView[];
  errors: { file: string; message: string }[];
  unresolved: { by: string; name: string }[];
};

export type WorkflowDetailView = WorkflowRowFields & {
  dir: string;
  /** `WORKFLOW.md` without its frontmatter; empty when the folder fails to load. */
  body: string;
  steps: WorkflowStepView[];
  /** Tasks whose input starts `Workflow: <name>`, newest first (ADR 0115). */
  runs: WorkflowRunView[];
  /** What the workflow's kind adds for the page (ADR 0122); absent when nothing. */
  kindView?: unknown;
};

/** The detail's `runs` is the list itself; the row's `runs` is its count. */
export type WorkflowRowFields = Omit<WorkflowRowView, "runs" | "running">;

export type { WorkflowRunView };
