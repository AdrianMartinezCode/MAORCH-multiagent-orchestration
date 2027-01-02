// The numbers of today's server (docs/plan/infrastructure/e2-containers-baseline.md),
// one subcommand per row of its table. Run with `pnpm exec tsx`.
//   load    [--turns 0,1,4,8] [--rounds 3] [--idle-seconds 10]  memory, CPU, claim time
//   claim   [--turns 1,4,8] [--rounds 3]                        claim time only
//     both: [--timeout-seconds 180] [--url U --token T [--agents a,b]]
//   agents  --dir <folder>   the agents a server at --url needs: copy them into its
//           agents folder (a git repository) and start it with --parallel 8 and
//           --claude-bin scripts/demo-claude.mjs. Its claude-sdk agents never finish.
//   commit  [--rounds 100] [--messages 1] [--task-changes 1] [--questions 0]
//           [--audit 20] [--steps 30] [--step-bytes 2000]       time of a turn's commit
//   largest --db <path>                                         the largest real turn
//   changes --db <path>                                         changes per turn
// Each takes --json. Reports hold numbers only: no stored text, name or path.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { type CommitShape, timeCommits } from "./lib/baseline-commit.ts";
import { type Level, type LoadOptions, runLoad } from "./lib/baseline-load.ts";
import {
  benchAgents,
  RESERVED_PORT,
  writeBenchAgents,
} from "./lib/baseline-server.ts";
import {
  CHANGE_LIMIT,
  changesPerTurn,
  largestTurns,
  type TurnSize,
} from "./lib/baseline-sizes.ts";
import type { Summary } from "./lib/baseline-stats.ts";

const USAGE =
  "usage: infra-baseline.ts load|claim|agents|commit|largest|changes [--json] (see the top of the file)";

/** What `agents` writes, and what a server at --url is sent to by default. */
const BENCH_AGENTS = benchAgents(8);

class UsageError extends Error {}

const options = {
  json: { type: "boolean" },
  db: { type: "string" },
  dir: { type: "string" },
  turns: { type: "string" },
  rounds: { type: "string" },
  "idle-seconds": { type: "string" },
  "timeout-seconds": { type: "string" },
  url: { type: "string" },
  token: { type: "string" },
  agents: { type: "string" },
  messages: { type: "string" },
  "task-changes": { type: "string" },
  questions: { type: "string" },
  audit: { type: "string" },
  steps: { type: "string" },
  "step-bytes": { type: "string" },
} as const;

type Values = ReturnType<
  typeof parseArgs<{ options: typeof options }>
>["values"];
type NumberFlag = Exclude<keyof Values, "json">;

function number(
  values: Values,
  flag: NumberFlag,
  fallback: number,
  min = 0,
): number {
  const raw = values[flag];
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isInteger(n) || n < min) {
    throw new UsageError(`--${flag} must be a whole number, ${min} or more`);
  }
  return n;
}

function loadOptions(command: "load" | "claim", values: Values): LoadOptions {
  const levels = (values.turns ?? (command === "load" ? "0,1,4,8" : "1,4,8"))
    .split(",")
    .map((turns) => number({ turns }, "turns", 0, command === "load" ? 0 : 1));
  if (levels.some((n) => n > 64)) throw new UsageError("--turns is at most 64");
  const base = {
    levels,
    rounds: number(values, "rounds", 3, 1),
    idleSeconds: number(values, "idle-seconds", 10),
    timeoutSeconds: number(values, "timeout-seconds", 180, 1),
    usage: command === "load",
  };
  const { url, token, agents } = values;
  if (url === undefined) {
    if (token !== undefined || agents !== undefined) {
      throw new UsageError("--token and --agents go with --url");
    }
    return base;
  }
  if (!token) throw new UsageError("--url needs --token");
  const parsed = URL.parse(url);
  if (!parsed) throw new UsageError("--url is not a URL");
  if (parsed.port === String(RESERVED_PORT)) {
    throw new UsageError(`port ${RESERVED_PORT} is never measured`);
  }
  return {
    ...base,
    remote: {
      url: parsed.origin,
      token,
      agents: agents?.split(",") ?? BENCH_AGENTS,
    },
  };
}

function database(values: Values): string {
  if (values.db === undefined) throw new UsageError("--db <path> is required");
  if (!existsSync(values.db)) throw new UsageError("--db: no such file");
  return values.db;
}

/** Columns padded to their widest cell. */
function table(rows: string[][]): string[] {
  const widths = (rows[0] ?? []).map((_, i) =>
    Math.max(...rows.map((r) => r[i]?.length ?? 0)),
  );
  return rows.map((r) =>
    r
      .map((cell, i) => cell.padEnd(widths[i] ?? 0))
      .join("  ")
      .trimEnd(),
  );
}

const fixed = (n: number, digits = 0) => n.toFixed(digits);

const spread = (s: Summary | null, digits: number) =>
  s
    ? `${fixed(s.median, digits)} / ${fixed(s.p99, digits)} / ${fixed(s.max, digits)}`
    : "-";

function loadReport(levels: Level[], usage: boolean): string[] {
  const memory = (m: Level["pssMb"]) =>
    m ? `${fixed(m.mean)} / ${fixed(m.max)}` : "-";
  const rows = levels.map((l) => [
    String(l.turns),
    String(l.running),
    String(l.done),
    String(l.failed),
    ...(usage
      ? [
          memory(l.pssMb),
          memory(l.rssMb),
          l.cpuPercent === null ? "-" : fixed(l.cpuPercent),
        ]
      : []),
    spread(l.claimMs, 0),
  ]);
  return [
    ...table([
      [
        "turns",
        "ran at once",
        "done",
        "failed",
        ...(usage ? ["PSS MB mean / max", "RSS MB mean / max", "CPU %"] : []),
        "claim ms median / p99 / max",
      ],
      ...rows,
    ]),
    ...(usage
      ? ["Memory and CPU are the whole process tree; CPU 100% is one core."]
      : []),
  ];
}

function sizeRow(name: string, t: TurnSize): string[] {
  const { messages, taskChanges, questions, auditRows, steps, bytes } = t;
  return [
    name,
    ...[messages, taskChanges, questions, auditRows, steps, bytes].map(String),
  ];
}

const leftOutLine = (n: number) => `${n} turns left out: tried more than once`;

type Report = { data: unknown; lines: string[]; ok?: boolean };

async function report(
  command: string | undefined,
  values: Values,
  log: (line: string) => void,
): Promise<Report> {
  if (command === "load" || command === "claim") {
    const load = loadOptions(command, values);
    const levels = await runLoad(load, log);
    if (load.remote && load.usage) {
      log("memory and CPU of a server at --url are not read here");
    }
    return {
      data: { levels },
      lines: loadReport(levels, load.usage),
      ok: levels.every((l) => l.failed === 0),
    };
  }
  if (command === "agents") {
    if (values.dir === undefined) {
      throw new UsageError("--dir <folder> is required");
    }
    writeBenchAgents(values.dir, BENCH_AGENTS);
    return {
      data: { agents: BENCH_AGENTS.length },
      lines: [`wrote ${BENCH_AGENTS.length} scripted agents`],
    };
  }
  if (command === "commit") {
    const shape: CommitShape = {
      messages: number(values, "messages", 1),
      taskChanges: number(values, "task-changes", 1),
      questions: number(values, "questions", 0),
      auditRows: number(values, "audit", 20),
      steps: number(values, "steps", 30),
      stepBytes: number(values, "step-bytes", 2000),
    };
    const result = timeCommits(number(values, "rounds", 100, 1), shape);
    return {
      data: result,
      lines: [
        `commit of ${shape.messages} messages, ${shape.taskChanges} task changes, ${shape.questions} questions, ${shape.auditRows} audit rows, ${shape.steps} steps of ${shape.stepBytes} bytes`,
        `ms median / p99 / max: ${spread(result.ms, 2)} (${result.rounds} commits)`,
      ],
    };
  }
  if (command === "largest") {
    const result = largestTurns(database(values));
    return {
      data: result,
      lines: [
        `${result.turns} turns`,
        leftOutLine(result.leftOut),
        ...table([
          [
            "",
            "messages",
            "task changes",
            "questions",
            "audit rows",
            "steps",
            "bytes",
          ],
          sizeRow("turn with most bytes", result.largestByBytes),
          sizeRow("maximum of each", result.max),
        ]),
      ],
    };
  }
  if (command === "changes") {
    const r = changesPerTurn(database(values));
    return {
      data: r,
      lines: [
        `${r.turns} turns`,
        leftOutLine(r.leftOut),
        `changes per turn: median ${r.median}, p99 ${r.p99}, max ${r.max}`,
        `turns over ${CHANGE_LIMIT}: ${r.over20} (${fixed(r.over20Share * 100, 2)}%)`,
      ],
    };
  }
  throw new UsageError(USAGE);
}

/** Returns the exit code: 0, 1 when a run or a turn failed, 2 for wrong arguments. */
export async function main(
  argv: string[],
  out: (line: string) => void = (line) => console.log(line),
  log: (line: string) => void = (line) => console.error(line),
): Promise<number> {
  try {
    let parsed: ReturnType<
      typeof parseArgs<{ options: typeof options; allowPositionals: true }>
    >;
    try {
      parsed = parseArgs({ args: argv, options, allowPositionals: true });
    } catch (error) {
      throw new UsageError((error as Error).message);
    }
    const { values, positionals } = parsed;
    if (positionals.length > 1) throw new UsageError(USAGE);
    const result = await report(positionals[0], values, log);
    if (values.json) out(JSON.stringify(result.data));
    else for (const line of result.lines) out(line);
    return result.ok === false ? 1 : 0;
  } catch (error) {
    log(`error: ${error instanceof Error ? error.message : String(error)}`);
    return error instanceof UsageError ? 2 : 1;
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  process.exitCode = await main(process.argv.slice(2));
}
