// Watches node:fs in every test file and fails one that reads an eval file or a
// docs-only file of this repo without being in the matching list
// (test/eval-reads-guard.ts).
// Not seen: reads of a child process, and of a copy of the files.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join, relative } from "node:path";
import { afterAll, expect } from "vitest";
import {
  docsFile,
  docsReads,
  evalFile,
  evalReads,
  fromLibrary,
  unlisted,
  unlistedDocs,
} from "./eval-reads-guard.ts";

const ROOT = join(import.meta.dirname, "..");
const PATCHED = Symbol.for("eval-reads");

function note(path: unknown) {
  const evalRead = evalFile(ROOT, path);
  if (evalRead !== undefined) evalReads.add(evalRead);
  const docsRead = docsFile(ROOT, path);
  if (docsRead === undefined) return;
  // Tools look up package.json on their own.
  if (docsRead === "package.json" && fromLibrary(new Error().stack ?? "")) {
    return;
  }
  docsReads.add(docsRead);
}

function watch(target: object, names: string[]) {
  const functions = target as Record<string, (...args: unknown[]) => unknown>;
  for (const name of names) {
    functions[name] = new Proxy(functions[name] as () => unknown, {
      apply(read, self, args) {
        note(args[0]);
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
docsReads.clear();

afterAll(() => {
  const testFile = relative(ROOT, expect.getState().testPath ?? "");
  const messages = [
    unlisted(testFile, evalReads),
    unlistedDocs(testFile, docsReads),
  ].filter((m) => m !== undefined);
  if (messages.length > 0) throw new Error(messages.join("\n"));
});
