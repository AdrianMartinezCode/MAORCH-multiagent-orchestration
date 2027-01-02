import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { FakeModel } from "../src/adapters/out/fake/fake-model.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { FEATURES } from "../src/main/feature-list.ts";
import { startStack } from "../src/main/stack.ts";
import { RULES_DIR } from "./prolog.ts";

// `startStack` installs the listed features again, so the probes are two of
// them that start nothing of their own.
const [quiet, probe] = FEATURES.filter((f) => !f.onStart);
afterEach(() => {
  delete quiet?.onStart;
  delete probe?.onStart;
});

it("awaits what onStart returned before close resolves", async () => {
  const root = mkdtempSync(join(tmpdir(), "stack-stop-"));
  mkdirSync(join(root, "agents"));
  const stopped: string[] = [];
  if (!quiet || !probe) throw new Error("no feature without a start");
  quiet.onStart = () => {};
  probe.onStart = () => async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    stopped.push("probe");
  };
  const stack = await startStack({
    agentsDir: join(root, "agents"),
    rulesDir: RULES_DIR,
    port: 0,
    store: new SqliteDatabase(join(root, "db.sqlite")),
    models: { get: () => new FakeModel([]) },
  });
  await stack.close();
  expect(stopped).toEqual(["probe"]);
  rmSync(root, { recursive: true, force: true });
});
