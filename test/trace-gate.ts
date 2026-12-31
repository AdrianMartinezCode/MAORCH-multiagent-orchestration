// A gate over the project's (or a fixture's) rules that traces, and the
// parsed trace of one of its decisions, for the gate trace tests.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { specLoader } from "../src/adapters/out/definitions/spec-cache.ts";
import {
  PrologActionPolicy,
  type TraceMode,
} from "../src/adapters/out/swipl/prolog-action.policy.ts";
import { PrologRules } from "../src/adapters/out/swipl/rules.ts";
import type { AgentSpec } from "../src/core/agent/domain/model/agent-spec.ts";
import { teamsDirFor } from "../src/core/agent/domain/model/team.ts";
import type { GateResult } from "../src/core/gate/domain/model/gate-result.ts";
import type {
  Trace,
  TraceNode,
} from "../src/core/gate/domain/model/gate-trace.ts";
import type { ActionPolicy } from "../src/core/gate/ports/out/action.policy.ts";
import { engine, RULES_DIR, rulesWithFirst } from "./prolog.ts";

/** A gate that traces every decision (or as `mode` says), returning `detail`. */
export function tracedGate(
  agentsDir: string,
  opts: {
    rulesDir?: string;
    teamsDir?: string;
    granted?: () => boolean;
    mode?: TraceMode;
    cap?: number;
    /** The specs when they are already read, so no decision stats their files. */
    agents?: () => AgentSpec[];
  } = {},
): { gate: ActionPolicy; rules: PrologRules } {
  const rules = new PrologRules(
    engine,
    opts.rulesDir ?? RULES_DIR,
    agentsDir,
    opts.teamsDir ?? teamsDirFor(agentsDir),
  );
  const gate = new PrologActionPolicy({
    rules,
    // As the production gate: read again only after a file changes (ADR 0176).
    agents: opts.agents ?? specLoader(agentsDir, []),
    ...(opts.granted && { granted: opts.granted }),
    traceMode: () => opts.mode ?? "all",
    ...(opts.cap !== undefined && { traceNodeCap: opts.cap }),
  });
  return { gate, rules };
}

/**
 * A copy of rules/ with `clause` first among the decide_rule/4 clauses and
 * `probe` (predicates it calls) as core/probe.pl. For the tracer tests.
 */
export function probeRules(clause: string, probe: string): string {
  const dir = rulesWithFirst(clause);
  writeFileSync(join(dir, "core", "probe.pl"), probe);
  return dir;
}

/** The trace a decision carried, parsed. */
export function traceOf(result: GateResult): Trace {
  const json = result.detail?.trace;
  if (!json) throw new Error("the decision has no trace");
  return JSON.parse(json) as Trace;
}

/** Every node of the tree, in order. */
export function nodes(trace: Trace): TraceNode[] {
  const out: TraceNode[] = [];
  const visit = (n: TraceNode) => {
    out.push(n);
    for (const c of n.children) visit(c);
  };
  visit(trace.root);
  return out;
}
