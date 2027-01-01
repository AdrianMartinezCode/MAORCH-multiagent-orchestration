import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { pluginFormat } from "../../../src/features/plugins/domain/model/format.ts";
import { GetPluginFormatQuery } from "../../../src/features/plugins/queries/get-plugin-format/get-plugin-format.query.ts";
import { GetPluginFormatUseCase } from "../../../src/features/plugins/queries/get-plugin-format/get-plugin-format.use-case.ts";
import { wireFeatures } from "../../../src/main/features.ts";
import { fsProject } from "../../support/agents.ts";
import { featuresApi } from "../../support/tasks.ts";
import { FakeSource } from "./fakes.ts";

const tmp = mkdtempSync(join(tmpdir(), "plugin-format-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("GetPluginFormatUseCase", () => {
  it("returns the format with the rule catalogue", () => {
    const out = new GetPluginFormatUseCase(new FakeSource(), [
      "manages_tasks",
    ]).execute(new GetPluginFormatQuery());
    expect(out).toEqual({
      ...pluginFormat(["manages_tasks"]),
      rules: { some_rule: {} },
    });
  });

  it("names the core-only keys it is given, in their order", () => {
    const out = new GetPluginFormatUseCase(new FakeSource(), [
      "manages_tasks",
      "claude_memory",
      "judges_evals",
    ]).execute(new GetPluginFormatQuery());
    expect(out.loadErrors[1]).toBe(
      "manages_tasks, claude_memory or judges_evals in a plugin agent: they are for core agents only.",
    );
    expect(out.frontmatterLimits[1]).toBe(
      "manages_tasks, claude_memory, judges_evals: not allowed.",
    );
  });

  it("names every core-only key of the server's wiring", () => {
    wireFeatures();
    const agentsDir = join(tmp, "agents");
    mkdirSync(agentsDir, { recursive: true });
    const { plugins } = featuresApi({
      store: new SqliteDatabase(join(tmp, "bus.db")),
      project: fsProject(agentsDir),
    });
    const out = plugins.getPluginFormat.execute(new GetPluginFormatQuery());
    expect(out.frontmatterLimits[1]).toBe(
      "manages_tasks, claude_memory, handles_feedback, manages_plugins, judges_evals, runs_evals, labels_evals: not allowed.",
    );
  });
});
