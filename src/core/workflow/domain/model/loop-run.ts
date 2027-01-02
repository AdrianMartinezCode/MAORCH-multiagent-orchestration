// The state of each verification-loop run, derived from its subtasks when the
// page asks; nothing is stored (ADR 0119). A subtask is the maker's or a
// verifier's by the `file:` of its `Workflow:` line, else by its agent; its
// iteration is the line's `iteration: n/N`, else counted from maker tasks.
// What a verifier's result says is read in loop-verdict.ts.

import {
  type Finding,
  findingKey,
  parseVerdict,
  type Verdict,
} from "../../../task/domain/model/loop-verdict.ts";
import { Task } from "../../../task/domain/model/task.ts";
import { fileNamed } from "../../../task/domain/model/workflow-title.ts";
import {
  type LoopFile,
  type LoopSettings,
  loopFiles,
  loopSettings,
} from "./kinds/verification-loop.ts";
import type { Workflow } from "./workflow.ts";
import type { KindRunStep, WorkflowRun } from "./workflow-run.ts";

/** One maker or verifier task of an iteration. */
export type LoopTask = {
  task: string;
  agent: string;
  file?: string;
  state: Task["state"];
};

export type VerifierCheck = LoopTask & {
  /** Absent while the task runs. */
  verdict?: Verdict;
  findings: Finding[];
};

export type LoopIteration = {
  n: number;
  maker?: LoopTask;
  verifiers: VerifierCheck[];
  /** `pass` when every verifier passed, `fail` when one failed, `pending` while any runs. */
  verdict: Verdict | "pending";
  /** The blocking findings, carried to the next iteration's maker. */
  blocking: string[];
  /** Against the iteration before: blocking findings new here, gone, still there. */
  diff: { new: number; resolved: number; persisting: number };
};

export type LoopOutcome =
  | "running"
  | "passed"
  | "accepted"
  | "exhausted"
  | "stuck"
  | "escalated"
  | "failed"
  | "canceled";

export type LoopRunView = {
  task: string;
  iterations: LoopIteration[];
  maxIterations: number;
  outcome: LoopOutcome;
  /** "verify 2/3": the phase and iteration of an open run; absent when over. */
  chip?: string;
};

const HEAD_ITER = /\biteration:\s*(\d+)/;

function role(
  t: Task,
  files: { maker: LoopFile; verifiers: LoopFile[] },
): { role: "maker" | "verifier"; file?: string } | undefined {
  const head = t.input.split("\n", 1)[0] ?? "";
  const file = fileNamed(head);
  if (file === files.maker.file) return { role: "maker", file };
  if (file && files.verifiers.some((v) => v.file === file)) {
    return { role: "verifier", file };
  }
  if (t.agent === files.maker.agent) return { role: "maker" };
  const v = files.verifiers.find((x) => x.agent === t.agent);
  return v ? { role: "verifier", file: v.file } : undefined;
}

/** The iterations of one run, from its subtasks in creation order. */
export function loopIterations(
  children: Task[],
  files: { maker: LoopFile; verifiers: LoopFile[] },
): LoopIteration[] {
  const byN = new Map<
    number,
    { maker?: LoopTask; verifiers: VerifierCheck[] }
  >();
  let at = 0;
  for (const t of children) {
    const r = role(t, files);
    if (!r) continue;
    const head = t.input.split("\n", 1)[0] ?? "";
    const said = Number(HEAD_ITER.exec(head)?.[1] ?? Number.NaN);
    const base: LoopTask = {
      task: t.id,
      agent: t.agent,
      ...(r.file && { file: r.file }),
      state: t.state,
    };
    if (r.role === "maker") {
      at = Number.isInteger(said) && said > 0 ? said : at + 1;
      const it = byN.get(at) ?? { verifiers: [] };
      it.maker = base; // a retried maker task replaces the one before
      byN.set(at, it);
    } else {
      const n = Number.isInteger(said) && said > 0 ? said : Math.max(at, 1);
      at = Math.max(at, n);
      const it = byN.get(n) ?? { verifiers: [] };
      const done = t.state === "completed";
      const parsed = done ? parseVerdict(t.result) : undefined;
      const check: VerifierCheck = {
        ...base,
        ...(parsed
          ? parsed
          : Task.isFinal(t.state)
            ? { verdict: "unknown" as const, findings: [] }
            : { findings: [] }),
      };
      // A verifier asked again in the same iteration replaces its last check.
      const same = it.verifiers.findIndex(
        (v) => (v.file ?? v.agent) === (check.file ?? check.agent),
      );
      if (same >= 0) it.verifiers[same] = check;
      else it.verifiers.push(check);
      byN.set(n, it);
    }
  }
  const out: LoopIteration[] = [];
  let before: Set<string> = new Set();
  for (const n of [...byN.keys()].sort((a, b) => a - b)) {
    const it = byN.get(n) as { maker?: LoopTask; verifiers: VerifierCheck[] };
    const verdicts = it.verifiers.map((v) => v.verdict);
    const verdict: LoopIteration["verdict"] =
      verdicts.length === 0 || verdicts.includes(undefined)
        ? "pending"
        : verdicts.includes("fail")
          ? "fail"
          : verdicts.every((v) => v === "pass")
            ? "pass"
            : "unknown";
    const blocking = it.verifiers.flatMap((v) =>
      v.findings.filter((f) => f.severity === "blocking").map((f) => f.text),
    );
    const keys = new Set(blocking.map(findingKey));
    const persisting = [...keys].filter((k) => before.has(k)).length;
    out.push({
      n,
      ...(it.maker && { maker: it.maker }),
      verifiers: it.verifiers,
      verdict,
      blocking,
      diff: {
        new: keys.size - persisting,
        resolved: [...before].filter((k) => !keys.has(k)).length,
        persisting,
      },
    });
    if (verdict !== "pending") before = keys;
  }
  return out;
}

/** The last two judged iterations failed on the same blocking findings. */
export function isStuck(iterations: LoopIteration[]): boolean {
  const judged = iterations.filter((i) => i.verdict === "fail");
  const [a, b] = judged.slice(-2);
  if (!a || !b || b.n !== a.n + 1 || b !== iterations[iterations.length - 1]) {
    return false;
  }
  const ka = new Set(a.blocking.map(findingKey));
  const kb = new Set(b.blocking.map(findingKey));
  return ka.size > 0 && ka.size === kb.size && [...ka].every((k) => kb.has(k));
}

/** What a run came to, from its state and its iterations. */
export function loopOutcome(
  state: Task["state"],
  iterations: LoopIteration[],
  max: number,
): LoopOutcome {
  const last = iterations[iterations.length - 1];
  const limit =
    last !== undefined &&
    last.verdict !== "pass" &&
    last.verdict !== "pending" &&
    (last.n >= max || isStuck(iterations));
  // Completed without a last pass (failed, unknown or never verified) is
  // accepted as it is, not passed.
  if (state === "completed") {
    return last?.verdict === "pass" ? "passed" : "accepted";
  }
  if (state === "failed") return "failed";
  if (state === "canceled") return "canceled";
  if (limit) {
    if (state === "input-required") return "escalated";
    return isStuck(iterations) && last.n < max ? "stuck" : "exhausted";
  }
  return "running";
}

/** The phase and iteration an open run is at; undefined before its first task. */
export function loopPhase(
  iterations: LoopIteration[],
): { phase: "make" | "verify"; n: number } | undefined {
  const last = iterations[iterations.length - 1];
  if (!last) return undefined;
  const phase =
    last.verifiers.length > 0
      ? "verify"
      : last.maker && !Task.isFinal(last.maker.state)
        ? "make"
        : "verify";
  return { phase, n: last.n };
}

function chipOf(iterations: LoopIteration[], max: number): string | undefined {
  const at = loopPhase(iterations);
  return at && `${at.phase} ${at.n}/${max}`;
}

/** The loop state of one run, from its subtasks in creation order. */
export function loopRun(
  run: WorkflowRun,
  children: Task[],
  files: { maker: LoopFile; verifiers: LoopFile[] },
  settings: LoopSettings,
): LoopRunView {
  const iterations = loopIterations(children, files);
  const outcome = loopOutcome(run.state, iterations, settings.maxIterations);
  const chip =
    outcome === "running"
      ? chipOf(iterations, settings.maxIterations)
      : undefined;
  return {
    task: run.task,
    iterations,
    maxIterations: settings.maxIterations,
    outcome,
    ...(chip && { chip }),
  };
}

/** `kindView` of a verification-loop workflow in `GET /api/workflows/:name`. */
export type VerificationLoopView = {
  settings: LoopSettings;
  maker: LoopFile;
  verifiers: LoopFile[];
  runs: LoopRunView[];
};

/** An open run's step chip: `verify 2/3` (the iteration of the cap). */
export function loopRunStep(
  workflow: Workflow,
  children: Task[],
): KindRunStep | undefined {
  const at = loopPhase(loopIterations(children, loopFiles(workflow)));
  if (!at) return undefined;
  return {
    step: at.phase,
    stepIndex: at.n,
    steps: loopSettings(workflow).maxIterations,
  };
}
