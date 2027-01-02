// The real sizes of turns, read from a database opened read only. Rows are read
// one at a time and hold ids and numbers only, so no stored text reaches memory
// beyond the row SQLite is measuring.
import Database from "better-sqlite3";
import { summarize } from "./baseline-stats.ts";

export type TurnSize = {
  messages: number;
  taskChanges: number;
  questions: number;
  auditRows: number;
  steps: number;
  /** Text bytes of the turn row, its steps, audit rows, sent messages and questions. */
  bytes: number;
};

/** The limit of changes per turn under check (docs/plan/infrastructure). */
export const CHANGE_LIMIT = 20;

const TASK_ACTIONS = new Set([
  "create_task",
  "update_task",
  "reply_task",
  "cancel_task",
]);

const emptySize = (): TurnSize => ({
  messages: 0,
  taskChanges: 0,
  questions: 0,
  auditRows: 0,
  steps: 0,
  bytes: 0,
});

type Row = { id: string; bytes: number };
type TurnRow = Row & { attempts: number };
type AuditRow = Row & { action: string; decision: string };

/** `octet_length` of the columns, null counting as 0. */
const size = (...columns: string[]) =>
  columns.map((c) => `coalesce(octet_length(${c}), 0)`).join(" + ");

/**
 * Every committed turn (a row of `turns`) with its counts. A message tried more
 * than once is left out and only counted: the audit rows of a released attempt
 * stay under the same message id, so its changes would count twice.
 */
function readTurns(path: string): { turns: TurnSize[]; leftOut: number } {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    const turns = new Map<string, TurnSize>();
    const each = <R extends Row>(
      sql: string,
      add: (t: TurnSize, r: R) => void,
    ) => {
      for (const row of db.prepare(sql).iterate() as IterableIterator<R>) {
        const turn = turns.get(row.id);
        if (!turn) continue;
        turn.bytes += row.bytes;
        add(turn, row);
      }
    };

    const own = db.prepare(
      `SELECT message_id AS id, attempts, ${size("output_text", "tool_calls_json", "metrics_json")} AS bytes
       FROM turns JOIN messages ON messages.id = turns.message_id`,
    );
    let leftOut = 0;
    for (const row of own.iterate() as IterableIterator<TurnRow>) {
      if (row.attempts > 1) leftOut++;
      else turns.set(row.id, { ...emptySize(), bytes: row.bytes });
    }
    each(
      `SELECT message_id AS id, ${size("data_json")} AS bytes FROM turn_steps`,
      (t) => t.steps++,
    );
    each<AuditRow>(
      `SELECT message_id AS id, action, decision, ${size("args_json", "facts_json", "action_term")} AS bytes FROM audit`,
      (t, r) => {
        t.auditRows++;
        if (r.decision !== "allow") return;
        if (r.action === "send_message") t.messages++;
        else if (r.action === "ask_human") t.questions++;
        else if (TASK_ACTIONS.has(r.action)) t.taskChanges++;
      },
    );
    each(
      `SELECT cause AS id, ${size("body")} AS bytes FROM messages WHERE cause IS NOT NULL`,
      () => {},
    );
    each(
      `SELECT message_id AS id, ${size("question", "options_json")} AS bytes FROM questions`,
      () => {},
    );
    return { turns: [...turns.values()], leftOut };
  } finally {
    db.close();
  }
}

export function changesPerTurn(path: string) {
  const { turns, leftOut } = readTurns(path);
  const changes = turns.map((t) => t.messages + t.taskChanges + t.questions);
  const over20 = changes.filter((n) => n > CHANGE_LIMIT).length;
  const summary = summarize(changes);
  return {
    turns: changes.length,
    median: summary?.median ?? 0,
    p99: summary?.p99 ?? 0,
    max: summary?.max ?? 0,
    over20,
    over20Share: changes.length === 0 ? 0 : over20 / changes.length,
    leftOut,
  };
}

/** The turn with the most bytes, and the maximum of each column over all turns. */
export function largestTurns(path: string) {
  const { turns, leftOut } = readTurns(path);
  let largestByBytes = emptySize();
  const max = emptySize();
  for (const turn of turns) {
    if (turn.bytes > largestByBytes.bytes) largestByBytes = turn;
    for (const key of Object.keys(max) as (keyof TurnSize)[]) {
      max[key] = Math.max(max[key], turn[key]);
    }
  }
  return { turns: turns.length, largestByBytes, max, leftOut };
}
