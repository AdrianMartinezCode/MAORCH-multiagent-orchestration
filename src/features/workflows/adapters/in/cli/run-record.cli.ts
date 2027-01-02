// A run's whole record as text for the human: every revision, attempt, output
// and error, nothing cut.

import type { RunRecord } from "../../../domain/model/run-record.ts";
import { textsInFull } from "../turn/actor.args.ts";
import { graphLines, type JsonGraph } from "./format.cli.ts";

/**
 * Text that agents wrote, shown as it is: a character that drives a terminal or
 * reorders a line is written out.
 */
export const harmless = (text: string): string =>
  text
    .replaceAll("\r\n", "\n")
    .replace(/(?![\n\t])[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, (c) => {
      const code = c.charCodeAt(0);
      return code < 0x100
        ? `\\x${code.toString(16).padStart(2, "0")}`
        : `\\u${code.toString(16)}`;
    });

const indented = (text: string, by: string): string[] =>
  text.split("\n").map((line) => `${by}${line}`);

/** A value of a run, whole. */
const value = (v: unknown): string =>
  typeof v === "string" ? v : JSON.stringify(v, null, 2);

const values = (of: object, by: string): string[] =>
  Object.entries(of).flatMap(([name, v]) => [
    `${by}${name}:`,
    ...indented(value(v), `${by}  `),
  ]);

type Revision = RunRecord["revisions"][number];

const graphOf = ({ json }: Revision): string[] => [
  ...graphLines(json as unknown as JsonGraph),
  ...textsInFull(json),
];

/** What of the graph and the parameters is gone and what is new. */
function changes(before: Revision, after: Revision): string[] {
  const lines = (r: Revision) => [
    ...graphOf(r),
    ...Object.entries(r.parameters).map(
      ([name, v]) => `parameter ${name}: ${JSON.stringify(v)}`,
    ),
  ];
  const old = lines(before);
  const now = lines(after);
  const gone = old.filter((l) => !now.includes(l)).map((l) => `- ${l}`);
  const made = now.filter((l) => !old.includes(l)).map((l) => `+ ${l}`);
  return ["changed:", ...gone, ...made];
}

function revisionLines(
  revision: Revision,
  before: Revision | undefined,
): string[] {
  const { revision: number, by, at, why } = revision;
  return [
    `revision ${number}  by ${by}  ${at}: ${why}`,
    ...indented(
      [...(before ? changes(before, revision) : []), ...graphOf(revision)].join(
        "\n",
      ),
      "  ",
    ),
  ];
}

function attemptLines(
  a: RunRecord["attempts"][number],
  index: number,
): string[] {
  const item = a.item === undefined ? "" : ` item ${a.item}`;
  const by = a.by ? `  by ${a.by.kind} ${a.by.id}` : "";
  const ended = a.outcome === undefined ? "" : ` with ${a.outcome}`;
  const times = [a.startedAt, a.endedAt].filter(Boolean).join(" to ");
  return [
    `${index + 1}. step ${a.step}${item}, execution ${a.execution}, try ${a.try}: ${a.state}${ended}${by}  $${a.costUsd.toFixed(2)}${times ? `  ${times}` : ""}`,
    ...(a.reason === undefined
      ? []
      : ["   reason:", ...indented(a.reason, "     ")]),
    ...(Object.keys(a.outputs ?? {}).length === 0 || a.outputs === undefined
      ? []
      : ["   outputs:", ...values(a.outputs, "     ")]),
    ...(a.error === undefined
      ? []
      : ["   error:", ...indented(a.error, "     ")]),
  ];
}

/** What the items of each execution returned, which attempts may not hold. */
function executionLines(run: RunRecord): string[] {
  return run.executions.flatMap((e) => [
    `step ${e.node}, execution ${e.number}: ${e.state}${e.outcome === undefined ? "" : ` with ${e.outcome}`}`,
    ...(e.outputs === undefined ? [] : values(e.outputs, "  ")),
    ...(e.error === undefined ? [] : indented(e.error, "  error: ")),
    ...(!e.leftOut?.length
      ? []
      : ["  left out:", ...indented(value(e.leftOut), "    ")]),
    ...(e.items ?? []).flatMap((item, i) => [
      `  item ${i + 1}: ${item.state}${item.outcome === undefined ? "" : ` with ${item.outcome}`}`,
      "    of:",
      ...indented(value(item.item), "      "),
      ...(item.outputs === undefined ? [] : values(item.outputs, "    ")),
      ...(item.error === undefined ? [] : indented(item.error, "    error: ")),
    ]),
  ]);
}

export function recordLines(run: RunRecord): string[] {
  const { shape, made, madeFrom, owner, parent } = run;
  const section = (title: string, lines: readonly string[]) =>
    lines.length > 0 ? ["", `${title}:`, ...lines] : [];
  const money =
    run.budgetUsd === undefined
      ? "no budget of its own"
      : `of $${run.budgetUsd.toFixed(2)}`;
  return [
    `run ${run.id}  ${run.workflow}  ${run.status}${run.result ? `  ${run.result}` : ""}`,
    `shape: ${shape.id} v${shape.version}  made: ${made}${madeFrom ? `  from: ${madeFrom.id} v${madeFrom.version}` : ""}`,
    `owner: ${owner.agent}, task ${owner.task}`,
    ...(run.startedBy ? [`started by: the ${run.startedBy}`] : []),
    ...(parent ? [`nested in run ${parent.run}, at step ${parent.step}`] : []),
    `started: ${run.startedAt}${run.endedAt ? `  ended: ${run.endedAt}` : ""}`,
    `spent: $${run.spentUsd.toFixed(2)} ${money}  executions: ${run.used.executions} of ${run.used.most}`,
    ...(run.cutShort ? [`cut short by: ${run.cutShort}`] : []),
    ...section("parameters", values(run.parameters, "  ")),
    ...section(
      "revisions",
      run.revisions.flatMap((r, i) => revisionLines(r, run.revisions[i - 1])),
    ),
    ...section("attempts", run.attempts.flatMap(attemptLines)),
    ...section("executions", executionLines(run)),
    ...section(
      "loops taken",
      run.loops.map((l) => `  ${l.from} -> ${l.to} on ${l.on}: ${l.times}`),
    ),
    ...section(
      "dropped joins",
      run.dropped.map(
        (d) =>
          `  ${d.at}: turned away ${d.turnedAway.join(", ")}; dropped ${d.arrivedFrom.join(", ")}`,
      ),
    ),
    ...section(
      "nested runs",
      run.nested.map(
        (n) =>
          `  ${n.id}  ${n.workflow}  ${n.status}${n.result ? `  ${n.result}` : ""}  $${n.spentUsd.toFixed(2)}`,
      ),
    ),
    ...section(
      "ends",
      run.ends.flatMap((end) => [
        `  ${end.end}: ${end.result}`,
        ...end.outputs.flatMap((o) => [
          `    ${o.name}:`,
          ...indented(o.value === undefined ? "" : value(o.value), "      "),
        ]),
      ]),
    ),
  ].map(harmless);
}
