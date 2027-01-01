// What a listing of workflow folders (shared, agent, team) holds and what is
// asked of it (ADR 0108, 0110). The listing is read by the workflow repository
// (adapters/out/definitions/workflow-listing.ts); shared by `cli workflows` and
// `GET /api/workflows`. It only reports.
import type { WorkflowKind } from "./kinds/workflow-kind.ts";
import type { Workflow } from "./workflow.ts";
import { byOrder } from "./workflow-router.ts";

export type WorkflowEntry = {
  readonly name: string;
  readonly owner: "shared" | "agent" | "team";
  readonly ownerId?: string;
  /** Absent when the folder fails to load. */
  readonly description?: string;
  /** `kind:` of `WORKFLOW.md` (ADR 0122); absent when the folder fails to load. */
  readonly kind?: WorkflowKind;
  readonly files?: number;
  readonly subWorkflows?: number;
  /** `agent:<id>` and `team:<id>` that name it. */
  readonly attachedBy: readonly string[];
  readonly dir: string;
};

/** A folder that fails to load; `dir` says which entry it belongs to. */
export type WorkflowLoadError = {
  readonly file: string;
  readonly message: string;
  readonly dir: string;
};

export type WorkflowListing = {
  readonly workflows: readonly WorkflowEntry[];
  readonly errors: readonly WorkflowLoadError[];
  /** Attached names that resolve nowhere. */
  readonly unresolved: readonly {
    readonly by: string;
    readonly name: string;
  }[];
};

/** One step of a workflow: a file at its root, in router order. */
export type WorkflowStep = {
  readonly id: string;
  readonly order?: number;
  readonly title: string;
  readonly agent?: string;
  readonly gate?: "human";
  readonly next?: readonly string[];
};

/** What reading a workflow's folder gave: the workflow, or why it is broken. */
export type WorkflowFolder =
  | { readonly workflow: Workflow }
  | { readonly broken: string };

/** The root files of a loaded workflow as steps. */
export function stepsOf(wf: Workflow): WorkflowStep[] {
  return wf.files
    .filter((f) => f.group === "")
    .sort(byOrder)
    .map((f) => ({
      id: f.name,
      ...(f.order !== undefined && { order: f.order }),
      title: f.description,
      ...(f.agent !== undefined && { agent: f.agent }),
      ...(f.gate !== undefined && { gate: f.gate }),
      ...(f.next !== undefined && { next: f.next }),
    }));
}

/**
 * Names of the workflows that resolve and are attached by any of `by`
 * (`agent:<id>`, `team:<id>`), once each, in listing order.
 */
export function attachedNames(
  listing: WorkflowListing,
  by: string[],
): string[] {
  const names: string[] = [];
  for (const w of listing.workflows) {
    if (w.attachedBy.some((b) => by.includes(b)) && !names.includes(w.name)) {
      names.push(w.name);
    }
  }
  return names;
}

/**
 * The workflows an agent reads (its own and its team's) in which a step names
 * it, with those steps' ids. `folders` is what each folder read as, by dir; a
 * broken one is left out.
 */
export function agentSteps(
  listing: WorkflowListing,
  folders: ReadonlyMap<string, WorkflowFolder>,
  agent: string,
  team?: string,
): { name: string; steps: string[] }[] {
  const by = [`agent:${agent}`, ...(team ? [`team:${team}`] : [])];
  const out: { name: string; steps: string[] }[] = [];
  for (const w of listing.workflows) {
    if (!w.attachedBy.some((b) => by.includes(b))) continue;
    if (out.some((o) => o.name === w.name)) continue;
    const folder = folders.get(w.dir);
    // A broken folder has no steps to show.
    if (!folder || "broken" in folder) continue;
    const steps = stepsOf(folder.workflow)
      .filter((s) => s.agent === agent)
      .map((s) => s.id);
    if (steps.length > 0) out.push({ name: w.name, steps });
  }
  return out;
}
