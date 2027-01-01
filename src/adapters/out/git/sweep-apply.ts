// The only part of the worktree and branch sweep that changes things
// (docs/plan/worktree-sweep/spec.md): it removes, pushes and opens PRs, with
// `sweep-remove.ts` and `sweep-publish.ts`. What the plan read is read again
// right before each change; any doubt or error keeps the item, with the reason.
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import type {
  SweepItem,
  SweepPlan,
  SweepTip,
} from "../../../core/worktree/domain/model/sweep-plan.ts";
import type {
  SweepEntry,
  SweepReport,
} from "../../../core/worktree/domain/model/sweep-report.ts";
import { type Gh, message } from "./sweep-exec.ts";
import type { SweepPorts } from "./sweep-ports.ts";
import { publish } from "./sweep-publish.ts";
import { kept, removeItem } from "./sweep-remove.ts";

export type ApplyDeps = SweepPorts & {
  gh: Gh;
  /** Where `runs/` and `data/browser/` go: `<filesDir>/<folder>/`. */
  filesDir: string;
  /** The JSON-lines report, appended to. */
  reportPath: string;
  /** Epoch ms; the clock of the grace periods. */
  now?: () => number;
  /** Aborted: the item at hand is finished at most, and nothing further changes. */
  signal?: AbortSignal;
  /** The limit of one `git worktree remove`; `REMOVE_TIMEOUT_MS` when not given. */
  removeTimeoutMs?: number;
};

export type Result = Omit<SweepEntry, "sweep" | "at" | "repo" | "folder">;

const MAX_REMOVALS = 100;

const publishable = ({ outcome }: SweepTip) =>
  outcome.action === "push-pr" || outcome.action === "open-pr";

/** What happens to one item; an item is never pushed and removed in one sweep. */
async function applyItem(
  deps: ApplyDeps,
  item: SweepItem,
  plan: SweepPlan,
  removals: Map<string, number>,
): Promise<Result[]> {
  const { repo } = item;
  try {
    const tips = item.tips.filter(publishable);
    if (tips.length > 0 && repo !== null) {
      const results: Result[] = [];
      for (const { sha } of tips) {
        const result = await publish(deps, item, sha, repo, plan).catch(
          (error): Result => kept(message(error)),
        );
        // A stopped sweep says nothing about the commit.
        const failed = result.action === "kept" && !deps.signal?.aborted;
        results.push({ ...result, sha, ...(failed && { noPr: true }) });
      }
      return results;
    }
    if (item.action === "remove" && repo !== null) {
      const count = removals.get(repo) ?? 0;
      if (count >= MAX_REMOVALS) {
        const reason = `over the limit of ${MAX_REMOVALS} removals in one sweep`;
        return [{ action: "waiting", reason }];
      }
      const result = await removeItem(deps, item, repo, plan.agents);
      if (result.action === "removed") removals.set(repo, count + 1);
      return [result];
    }
    const action = item.action === "wait" ? "waiting" : "kept";
    return [{ action, reason: item.reason }];
  } catch (error) {
    return [kept(message(error))];
  }
}

/** Does what the plan says, checking everything again first. */
export async function applySweep(
  deps: ApplyDeps,
  plan: SweepPlan,
): Promise<SweepReport> {
  const time = () => new Date(deps.now?.() ?? Date.now()).toISOString();
  const report: SweepReport = {
    sweep: time(),
    entries: [],
    totals: { removed: 0, "pr-opened": 0, kept: 0, waiting: 0 },
  };
  // Nothing is changed when what was done cannot be written down.
  await mkdir(dirname(deps.reportPath), { recursive: true });
  await appendFile(deps.reportPath, "");

  const removals = new Map<string, number>();
  for (const item of plan.items) {
    // The holds are sync database reads, and a kept item awaits nothing else.
    await yieldToEvents();
    if (deps.signal?.aborted) break;
    const results = await applyItem(deps, item, plan, removals);
    for (const result of results) {
      const entry: SweepEntry = {
        sweep: report.sweep,
        at: time(),
        repo: item.repo,
        folder: item.folder,
        ...result,
      };
      report.entries.push(entry);
      report.totals[entry.action]++;
      await appendFile(deps.reportPath, `${JSON.stringify(entry)}\n`);
    }
  }
  return report;
}
