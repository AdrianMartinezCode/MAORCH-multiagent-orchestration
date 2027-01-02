// The only part of the worktree and branch sweep that changes things
// (docs/plan/worktree-sweep/spec.md): it removes, pushes and opens PRs, with
// `sweep-remove.ts` and `sweep-publish.ts`. What the plan read is read again
// right before each change; any doubt or error keeps the item, with the reason.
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
import type { SweepReportRepository } from "../../../core/worktree/ports/out/sweep-report.repository.ts";
import { type Gh, message } from "./sweep-exec.ts";
import type { ProcessScan } from "./sweep-in-use.ts";
import { lockSweep } from "./sweep-lock.ts";
import type { SweepPorts } from "./sweep-ports.ts";
import { publish } from "./sweep-publish.ts";
import { kept, removeItem } from "./sweep-remove.ts";
import { expireSaved } from "./sweep-saved.ts";

export type ApplyDeps = SweepPorts & {
  gh: Gh;
  /** Where `runs/` and `data/browser/` go: `<filesDir>/<folder>/`. */
  filesDir: string;
  /** Where each entry is written, as it happens, beside those of earlier sweeps. */
  report: Pick<SweepReportRepository, "open" | "append" | "entries">;
  /** Epoch ms; the clock of the grace periods. */
  now?: () => number;
  /** Aborted: the item at hand is finished at most, and nothing further changes. */
  signal?: AbortSignal;
  /** The limit of one `git worktree remove`; `REMOVE_TIMEOUT_MS` when not given. */
  removeTimeoutMs?: number;
  /** The processes that may use a folder; the machine's when not given. */
  readProcesses?: () => Promise<ProcessScan>;
};

export type Result = Omit<SweepEntry, "sweep" | "at" | "repo" | "folder">;

const MAX_REMOVALS = 100;
/** The first sweep of a repo takes few, so that a wrong rule costs little. */
const FIRST_REMOVALS = 10;

const publishable = ({ outcome }: SweepTip) =>
  outcome.action === "push-pr" || outcome.action === "open-pr";

/** What happens to one item; an item is never pushed and removed in one sweep. */
async function applyItem(
  deps: ApplyDeps,
  item: SweepItem,
  plan: SweepPlan,
  removals: Map<string, number>,
  swept: ReadonlySet<string>,
  locks: Map<string, () => void>,
): Promise<Result[]> {
  const { repo } = item;
  try {
    const tips = item.tips.filter(publishable);
    const changes = tips.length > 0 || item.action === "remove";
    if (changes && repo !== null && !locks.has(repo)) {
      const release = lockSweep(repo);
      if (!release) {
        return [kept("another sweep is at work in this repository")];
      }
      locks.set(repo, release);
    }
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
      const first = !swept.has(repo);
      const limit = first ? FIRST_REMOVALS : MAX_REMOVALS;
      if (count >= limit) {
        const which = first ? "this repository's first sweep" : "one sweep";
        const reason = `over the limit of ${limit} removals in ${which}`;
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
    unreadProcesses: plan.unreadProcesses,
  };
  // Nothing is changed when what was done cannot be written down.
  await deps.report.open();

  const earlier = await deps.report.entries();
  // Only a removal ends a repo's first sweep: then there is one to look at.
  const swept = new Set(
    earlier.flatMap((e) => (e.action === "removed" ? (e.repo ?? []) : [])),
  );
  const removals = new Map<string, number>();
  // Each repository's, from its first change to the end of the sweep.
  const locks = new Map<string, () => void>();
  try {
    for (const item of plan.items) {
      // The holds are sync database reads, and a kept item awaits nothing else.
      await yieldToEvents();
      if (deps.signal?.aborted) break;
      const results = await applyItem(deps, item, plan, removals, swept, locks);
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
        await deps.report.append(entry);
      }
    }
  } finally {
    for (const release of locks.values()) release();
  }
  for (const repo of plan.knownRepos) {
    if (deps.signal?.aborted) break;
    // A repo whose refs cannot be read or deleted keeps them.
    await expireSaved(repo, deps.now?.() ?? Date.now()).catch(() => {});
  }
  return report;
}
