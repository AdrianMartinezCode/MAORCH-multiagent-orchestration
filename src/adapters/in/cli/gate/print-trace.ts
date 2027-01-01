// A trace as `gate explain` and `gate trace` print it.
import type {
  ClauseRef,
  LayerStep,
  Trace,
  TraceNode,
} from "../../../../core/gate/domain/model/gate-trace.ts";

const LABEL: Record<LayerStep["step"], string> = {
  decide_rule: "decide_rule/4",
  team: "team",
  agent: "agent",
  taint: "taint/6",
  grant: "grant",
};

const at = (c: ClauseRef | undefined) => (c ? `  ${c.file}:${c.line}` : "");

/** One line per layer: where the answer came from and where it changed. */
function layers(steps: LayerStep[]): string[] {
  return steps.map((s, i) => {
    const out = `${s.out.decision} ${s.out.rule}`;
    const what =
      i === 0 ? out : s.changed ? `${out} (changed)` : s.applied ? "kept" : "—";
    return `  ${i + 1} ${LABEL[s.step]}: ${what}${at(s.clause)}`;
  });
}

/** The matched path of the proof tree, indented; failed branches are left out. */
function tree(node: TraceNode, depth = 0): string[] {
  if (node.result !== "matched" && depth > 0) return [];
  const mark = node.kind === "cut" ? "!" : node.kind;
  const folded = node.collapsed ? ` (×${node.collapsed.count})` : "";
  const line = `${"  ".repeat(depth + 1)}${mark} ${node.goalAtExit ?? node.goal}${folded}${at(node.clause)}`;
  return [line, ...node.children.flatMap((c) => tree(c, depth + 1))];
}

/** `head`, then the layers and the proof. */
export function printTrace(
  out: (line: string) => void,
  trace: Trace,
  head: string,
): void {
  out(head);
  out("layers:");
  for (const l of layers(trace.steps)) out(l);
  if (trace.error) out(`error: ${trace.error.term}${at(trace.error.at)}`);
  out("proof (matched path; --json for every branch):");
  for (const l of tree(trace.root)) out(l);
  if (trace.truncatedAt) out(`  … truncated at node ${trace.truncatedAt}`);
}
