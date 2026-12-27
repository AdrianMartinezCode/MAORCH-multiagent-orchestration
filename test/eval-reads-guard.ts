// Which eval files of this repo a test file reads (ADR 0201): a landing of eval
// cases runs only the tests of `LANDING_TESTS`, so every reader must be there.
// `setup-eval-reads.ts` feeds the set. Only content reads count: the spec cache
// lists and stats every agent folder, which no landed file can break.
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { LANDING_TESTS } from "../src/features/evals/domain/landing-tests.ts";

const EVAL_FILE =
  /^(?:(?:agents|teams)\/[^/]+\/evals|evals\/(?:fixtures|rubrics))\/./;

/** On the global object: a reused worker loads this module once per test file. */
const shared = globalThis as { evalReads?: Set<string> };
shared.evalReads ??= new Set();
export const evalReads = shared.evalReads;

export function evalFile(root: string, path: unknown): string | undefined {
  if (typeof path !== "string" && !(path instanceof URL)) return;
  const file = typeof path === "string" ? path : fileURLToPath(path);
  const below = relative(root, resolve(file)).split(sep).join("/");
  return EVAL_FILE.test(below) ? below : undefined;
}

export const recordedEvalReads = (): ReadonlySet<string> => evalReads;

/** Why `testFile` must be added to the list, or undefined when it need not. */
export function unlisted(
  testFile: string,
  reads: Iterable<string>,
): string | undefined {
  const [first] = reads;
  const listed = LANDING_TESTS.some(
    (t) => testFile === t || testFile.startsWith(`${t}/`),
  );
  if (first === undefined || listed) return;
  return `${testFile} reads ${first}, but a landing of eval cases does not run it: add it to src/features/evals/domain/landing-tests.ts (ADR 0201)`;
}
