// One bucket of a scorecard (ADR 0162 §2): the numbers of each dimension over
// the facts created in it.

import { parseVerdict } from "../../../../core/task/domain/model/loop-verdict.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type {
  Collaboration,
  Efficiency,
  Rate,
  ScorecardWeek,
} from "./scorecard.ts";
import type { ScorecardFact } from "./scorecard-fact.ts";
import { wilson } from "./stats.ts";

/** `pass` of `n`, with its Wilson interval; null where `n` is 0. */
export function rateOf(pass: number, n: number): Rate {
  const interval = wilson(pass, n);
  return {
    n,
    pass,
    rate: n === 0 ? null : pass / n,
    low: interval?.low ?? null,
    high: interval?.high ?? null,
  };
}

const mean = (xs: number[]): number | null =>
  xs.length === 0 ? null : xs.reduce((s, x) => s + x, 0) / xs.length;

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

const finished = (f: ScorecardFact) => Task.isFinal(f.state);

/** Wall time of a task in seconds. */
const wallSeconds = (f: ScorecardFact) =>
  (Date.parse(f.updatedAt) - Date.parse(f.createdAt)) / 1000;

/**
 * What a verifier's word on the first try says; unknown when it is not a
 * completed task that says it passed or failed: with its step's outcome when it
 * is a step of a run, with its verdict line otherwise.
 */
function verdictOf({
  state,
  result,
  step,
}: NonNullable<ScorecardFact["check"]>) {
  if (state !== "completed") return "unknown";
  if (!step) return parseVerdict(result ?? undefined).verdict;
  if (step.outcome === "pass") return "pass";
  // A reviewer's step ends with `findings` where another ends with `fail`.
  return step.outcome === "fail" || step.outcome === "findings"
    ? "fail"
    : "unknown";
}

function efficiency(facts: ScorecardFact[]): Efficiency {
  const done = facts.filter(finished);
  const completed = done.filter((f) => f.state === "completed").length;
  const cost = done.reduce((s, f) => s + f.costUsd, 0);
  return {
    costPerSuccessUsd: completed === 0 ? null : cost / completed,
    turnsPerTask: mean(done.map((f) => f.turns)),
    toolCallsPerTask: mean(done.map((f) => f.toolCalls)),
    medianWallSeconds: median(done.map(wallSeconds)),
  };
}

function collaboration(facts: ScorecardFact[]): Collaboration {
  const done = facts.filter(finished);
  const sum = (pick: (f: ScorecardFact) => number) =>
    done.reduce((s, f) => s + pick(f), 0);
  const tasks = sum((f) => f.treeSize);
  return {
    subtasksPerTask: mean(done.map((f) => f.treeSize - 1)),
    meanDepth: tasks === 0 ? null : sum((f) => f.depthSum) / tasks,
    maxDepth:
      done.length === 0 ? null : Math.max(...done.map((f) => f.maxDepth)),
    reworkPerTask: mean(done.map((f) => f.rework)),
    questionsPerTask: mean(done.map((f) => f.questions)),
    approvalsPerTask: mean(done.map((f) => f.approvals)),
  };
}

/** One bucket: the dimensions of the profile over `facts`. */
export function bucket(
  week: string,
  facts: ScorecardFact[],
  dimensions: string[],
): ScorecardWeek {
  const out: ScorecardWeek = {
    week,
    tasks: facts.length,
    canceled: facts.filter((f) => f.state === "canceled").length,
  };
  for (const dim of dimensions) {
    if (dim === "success") {
      const judged = facts.filter(
        (f) => f.state === "completed" || f.state === "failed",
      );
      const pass = judged.filter((f) => f.state === "completed").length;
      out.success = {
        ...rateOf(pass, judged.length),
        failed: judged.length - pass,
      };
    } else if (dim === "rating") {
      const count = (r: string) => facts.filter((f) => f.rating === r).length;
      const auto = (r: string) =>
        facts.filter((f) => f.autoRating === r).length;
      const [good, mixed, bad] = [count("good"), count("mixed"), count("bad")];
      out.rating = {
        ...rateOf(good, good + mixed + bad),
        good,
        mixed,
        bad,
        auto: { good: auto("good"), mixed: auto("mixed"), bad: auto("bad") },
      };
    } else if (dim === "verified") {
      const known = facts
        .flatMap((f) => (f.check ? [verdictOf(f.check)] : []))
        .filter((v) => v !== "unknown");
      out.verified = rateOf(
        known.filter((v) => v === "pass").length,
        known.length,
      );
    } else if (dim === "policy") {
      const done = facts.filter(finished);
      const total = (pick: (f: ScorecardFact) => number) =>
        done.reduce((s, f) => s + pick(f), 0);
      // A gate denial is counted, not failed: the human decided that policy
      // passes when the task had no timeout, stall or retry.
      const clean = done.filter((f) => f.timeouts + f.stalls + f.retries === 0);
      out.policy = {
        ...rateOf(clean.length, done.length),
        denials: total((f) => f.denials),
        denialsPerTask:
          done.length === 0 ? null : total((f) => f.denials) / done.length,
        timeouts: total((f) => f.timeouts),
        stalls: total((f) => f.stalls),
        retries: total((f) => f.retries),
      };
    } else if (dim === "efficiency") {
      out.efficiency = efficiency(facts);
    } else if (dim === "collaboration") {
      out.collaboration = collaboration(facts);
    }
  }
  return out;
}
