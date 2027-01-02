// Reads the workflow folders (ADR 0108): `WORKFLOW.md`, the `.md` files below it
// and the sub-workflows, fresh on every call. The checks are in
// core/workflow/domain/model/.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type {
  AgentId,
  TeamId,
  TeamRole,
} from "../../../core/agent/domain/model/agent-id.ts";
import type { WorkflowDef } from "../../../core/agent/domain/model/agent-spec.ts";
import {
  type AgentNames,
  folderName,
  type PluginScope,
  qualify,
} from "../../../core/plugin/domain/model/plugin-id.ts";
import { corePluginRoot } from "../../../core/plugin/domain/model/plugin-root.ts";
import { AgentConfigError } from "../../../core/shared/agent-config.error.ts";
import {
  readableWorkflows,
  type WorkflowOwner,
  workflowCandidates,
  workflowNotFound,
} from "../../../core/workflow/domain/model/resolve-workflow.ts";
import {
  buildWorkflow,
  findSub,
  MAX_DEPTH,
  parseWorkflowFile,
  parseWorkflowHead,
  type Workflow,
  type WorkflowFile,
} from "../../../core/workflow/domain/model/workflow.ts";
import {
  stepsOf,
  type WorkflowStep,
} from "../../../core/workflow/domain/model/workflow-listing.ts";
import {
  cutFileBody,
  workflowBlock,
  workflowFileEntry,
} from "../../../core/workflow/domain/model/workflow-router.ts";
import { agentNamesFor } from "./agent-names.ts";
import { splitFrontmatter } from "./frontmatter.ts";

/** Every `.md` below `dir`, and the subfolders that hold their own `WORKFLOW.md`. */
function scan(dir: string, rel: string, out: { md: string[]; subs: string[] }) {
  for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (existsSync(join(dir, path, "WORKFLOW.md"))) out.subs.push(path);
      else scan(dir, path, out);
    } else if (e.isFile() && e.name.endsWith(".md") && path !== "WORKFLOW.md") {
      out.md.push(path);
    }
  }
}

function readFile(
  dir: string,
  path: string,
  names: AgentNames | undefined,
  kindKeys: readonly string[],
): WorkflowFile {
  const file = join(dir, path);
  const { data } = splitFrontmatter(readFileSync(file, "utf8"), file);
  return parseWorkflowFile(
    data,
    file,
    path,
    basename(path, ".md"),
    kindKeys,
    names,
  );
}

/**
 * Loads the workflow in `dir`; `agentsDir` makes `agent:` keys checked against
 * it. In a plugin (`scope`) a short `agent:` or `planner:` means the plugin's
 * agent, else core's, and loads as its full id (ADR 0154).
 */
export function loadWorkflow(
  dir: string,
  depth = 1,
  agentsDir?: string,
  scope?: PluginScope,
): Workflow {
  const names = agentsDir ? agentNamesFor(agentsDir, scope) : undefined;
  const file = join(dir, "WORKFLOW.md");
  if (!existsSync(file)) {
    throw new AgentConfigError(file, null, "not found");
  }
  if (depth > MAX_DEPTH) {
    throw new AgentConfigError(
      file,
      "depth",
      `workflows nest at most ${MAX_DEPTH} deep`,
    );
  }
  const { data, body } = splitFrontmatter(readFileSync(file, "utf8"), file);
  const head = parseWorkflowHead(data, file, basename(dir));
  const found: { md: string[]; subs: string[] } = { md: [], subs: [] };
  scan(dir, "", found);
  const files = found.md
    .sort()
    .map((p) => readFile(dir, p, names, head.def.fileKeys));
  const subs = found.subs
    .sort()
    .map((p) => loadWorkflow(join(dir, p), depth + 1, agentsDir, scope));
  const wf = buildWorkflow(head, file, { body, dir, depth, files, subs });
  const { planner } = wf.settings;
  if (names && typeof planner === "string") {
    wf.settings.planner = names.resolve(planner);
  }
  return wf;
}

/**
 * The body, without frontmatter, of one file of `wf` (not of a sub-workflow),
 * cut at 64 KB. Throws on a bad path before reading anything.
 */
export function readWorkflowFile(wf: Workflow, file: string): string {
  const entry = workflowFileEntry(wf, file);
  const path = join(wf.dir, entry.path);
  const { body } = splitFrontmatter(readFileSync(path, "utf8"), path);
  return cutFileBody(body);
}

/** The folder `name` means: the first of `owners` that has it, else the shared one. */
export function resolveWorkflow(
  root: string,
  owners: WorkflowOwner[],
  name: string,
): { dir: string; owner: "agent" | "team" | "shared" } {
  const found = workflowCandidates(root, owners, name).find(({ dir }) =>
    existsSync(join(dir, "WORKFLOW.md")),
  );
  if (!found) throw workflowNotFound(root, owners, name);
  return found;
}

/**
 * `resolveWorkflow`, then for a plugin's short name core's shared workflow
 * (ADR 0154); `own` is false for that one. Throws the first refusal when
 * neither has it.
 */
export function resolveScoped(
  root: string,
  owners: WorkflowOwner[],
  short: string,
  scope?: PluginScope,
): ReturnType<typeof resolveWorkflow> & { own: boolean } {
  try {
    return { ...resolveWorkflow(root, owners, short), own: true };
  } catch (err) {
    if (!scope || short.includes(".")) throw err;
    const coreRoot = corePluginRoot(scope.coreAgentsDir).definitionsDir;
    try {
      return { ...resolveWorkflow(coreRoot, [], short), own: false };
    } catch {
      throw err;
    }
  }
}

/** The root files of the workflow in `dir` as steps; throws when it fails to load. */
export function workflowSteps(
  dir: string,
  agentsDir: string,
  scope?: PluginScope,
): WorkflowStep[] {
  return stepsOf(loadWorkflow(dir, 1, agentsDir, scope));
}

/** The workflow `path` (`dev-change/hotfix`) in the folder of its root, or undefined. */
export function workflowAt(
  def: { dir: string },
  path: string,
  agentsDir?: string,
  scope?: PluginScope,
): Workflow | undefined {
  return findSub(
    loadWorkflow(def.dir, 1, agentsDir, scope),
    path.split("/").slice(1),
  );
}

/**
 * The workflows `agentId` may read and the prompt block for them. Its own names
 * and its team's are readable (the team's for every member); the prompt lists
 * its own, and the team's only for the lead. A bad folder throws.
 */
export function workflowFields(
  root: string,
  agentId: AgentId,
  own: string[],
  team?: { id: TeamId; role: TeamRole; workflowNames: string[] },
  scope?: PluginScope,
): { workflows: WorkflowDef[]; workflowContext?: string } {
  const agentsDir = join(root, "agents");
  // In a plugin the ids are `<plugin>.<folder>`; the folders are plain.
  const agentOwner: WorkflowOwner = {
    kind: "agent",
    id: folderName(scope?.id, agentId),
  };
  const teamOwner: WorkflowOwner | undefined = team && {
    kind: "team",
    id: folderName(scope?.id, team.id),
  };
  const wanted = readableWorkflows(
    agentOwner,
    own,
    team &&
      teamOwner && {
        owner: teamOwner,
        role: team.role,
        names: team.workflowNames,
      },
  );
  const seen = new Set<string>();
  const workflows: WorkflowDef[] = [];
  for (const { owners, name: written, inPrompt } of wanted) {
    // A short name is the plugin's workflow first, then core's shared one (ADR 0154).
    const short = folderName(scope?.id, written);
    let found: ReturnType<typeof resolveScoped>;
    try {
      found = resolveScoped(root, owners, short, scope);
    } catch (err) {
      // A name without a folder is a shape's, or nobody's: the listing says which,
      // since this loader reads no database (w7-cutover.md, decision 4).
      if (!(err instanceof AgentConfigError)) throw err;
      if (!seen.has(short)) {
        seen.add(short);
        const owner = owners[0]?.kind ?? "shared";
        workflows.push({ name: short, description: "", owner, inPrompt });
      }
      continue;
    }
    const name = scope && found.own ? qualify(scope.id, short) : short;
    if (seen.has(name)) continue;
    seen.add(name);
    const wf = found.own
      ? loadWorkflow(found.dir, 1, agentsDir, scope)
      : loadWorkflow(found.dir, 1, scope?.coreAgentsDir);
    workflows.push({
      name,
      description: wf.description,
      dir: found.dir,
      owner: found.owner,
      inPrompt,
      ...(wf.kind !== "sequence" && { kind: wf.kind }),
    });
  }
  const block = workflowBlock(workflows);
  return { workflows, ...(block && { workflowContext: block }) };
}
