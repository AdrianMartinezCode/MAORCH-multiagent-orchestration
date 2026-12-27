// Watches node:fs in every test file and fails one that reads an eval file of
// this repo without being in the landing's list (test/eval-reads-guard.ts).
// Not seen: reads of a child process, and of a copy of the files.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join, relative } from "node:path";
import { afterAll, expect } from "vitest";
import { evalFile, evalReads, unlisted } from "./eval-reads-guard.ts";

const ROOT = join(import.meta.dirname, "..");
const PATCHED = Symbol.for("eval-reads");

function watch(target: object, names: string[]) {
  const functions = target as Record<string, (...args: unknown[]) => unknown>;
  for (const name of names) {
    functions[name] = new Proxy(functions[name] as () => unknown, {
      apply(read, self, args) {
        const file = evalFile(ROOT, args[0]);
        if (file !== undefined) evalReads.add(file);
        return Reflect.apply(read, self, args);
      },
    });
  }
}

if (!(PATCHED in fs)) {
  Object.assign(fs, { [PATCHED]: true });
  watch(fs, [
    "createReadStream",
    "open",
    "openSync",
    "readFile",
    "readFileSync",
  ]);
  watch(fs.promises, ["open", "readFile"]);
  syncBuiltinESMExports();
}
evalReads.clear();

afterAll(() => {
  const testFile = relative(ROOT, expect.getState().testPath ?? "");
  const message = unlisted(testFile, evalReads);
  if (message !== undefined) throw new Error(message);
});
