// The state of a run as stored text, without its graph, which is kept once per
// revision. It is checked when read and then taken as parsed, so that no key of
// a value is lost, `__proto__` included. Each `satisfies` names every field of
// its type: one added to the domain does not compile until it is listed here.

import { z } from "zod";
import type {
  Arrival,
  DroppedJoin,
  EdgeCount,
  Execution,
  Mark,
  RunItem,
  TakenEdge,
  WorkflowRun,
} from "../../../domain/model/run.ts";

type State = Omit<WorkflowRun, "graph" | "tree">;

type Shape<T> = Record<keyof T, z.ZodType>;

const record = z.custom<object>(
  (v) => typeof v === "object" && v !== null && !Array.isArray(v),
  "not an object",
);
const value = z.custom((v) => v !== undefined, "missing");
const text = z.string();
const texts = z.array(text);
const count = z.number().int().min(0);
const held = z.enum(["owner", "answer", "approval"]);

const arrival = z.strictObject({
  to: text,
  from: text.optional(),
  loop: z.boolean(),
} satisfies Shape<Arrival>);

const mark = z.strictObject({
  at: text,
  from: text,
  via: text.optional(),
} satisfies Shape<Mark>);

const taken = z.strictObject({
  to: text,
  on: text,
} satisfies Shape<TakenEdge>);

const item = z.strictObject({
  item: value,
  state: z.enum(["waiting", "running", "held", "ended"]),
  heldFor: held.optional(),
  outcome: text.optional(),
  outputs: record.optional(),
  error: text.optional(),
  runs: count,
  queued: z.enum(["resume", "again"]).optional(),
} satisfies Shape<RunItem>);

const execution = z.strictObject({
  node: text,
  number: count,
  arrivedFrom: texts,
  state: z.enum(["running", "held", "ended"]),
  heldFor: held.optional(),
  outcome: text.optional(),
  outputs: record.optional(),
  error: text.optional(),
  took: z.array(taken).optional(),
  items: z.array(item).optional(),
  leftOut: z.array(value).optional(),
} satisfies Shape<Execution>);

const edgeCount = z.strictObject({
  from: text,
  to: text,
  on: text,
  times: count,
} satisfies Shape<EdgeCount>);

const dropped = z.strictObject({
  at: text,
  arrivedFrom: texts,
  turnedAway: texts,
} satisfies Shape<DroppedJoin>);

const state = z.strictObject({
  parameters: record,
  dataParameters: texts,
  revision: count,
  arrivals: z.array(arrival),
  marks: z.array(mark),
  executions: z.array(execution),
  counts: z.array(edgeCount),
  ends: texts,
  dropped: z.array(dropped),
  stopped: z.enum(["cap", "owner"]).optional(),
  countedElsewhere: count,
} satisfies Shape<State>);

export function writeRunState(run: WorkflowRun): string {
  return JSON.stringify({ ...run, graph: undefined });
}

export function readRunState(
  stored: string,
): { readonly value: State } | { readonly problem: string } {
  let json: unknown;
  try {
    json = JSON.parse(stored);
  } catch {
    return { problem: "its state is not JSON" };
  }
  const { error } = state.safeParse(json);
  if (!error) return { value: json as State };
  const where = error.issues
    .map((i) => `${i.path.join(".")}: ${i.message}`)
    .join("; ");
  return { problem: `its state does not read: ${where}` };
}
