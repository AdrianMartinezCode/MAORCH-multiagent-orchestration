// The shape use cases as `main` builds them, and what they take from the core.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import type { ListAgentsQuery } from "../../../src/core/agent/queries/list-agents/list-agents.query.ts";
import type { ListTeamsQuery } from "../../../src/core/agent/queries/list-teams/list-teams.query.ts";
import { CoreShapePartsReader } from "../../../src/features/workflows/adapters/out/core/core-shape-parts.reader.ts";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { ListShapesQuery } from "../../../src/features/workflows/queries/list-shapes/list-shapes.query.ts";
import { wireFeatures } from "../../../src/main/features.ts";
import { fsProject } from "../../support/agents.ts";
import { featuresApi } from "../../support/tasks.ts";
import {
  agentStep,
  by,
  content,
  human,
  places,
  refusal,
} from "./support/shape-use-cases.ts";

describe("the agents and teams of a graph", () => {
  it("are those of the actor's folder, teams by their address", () => {
    const asked: unknown[] = [];
    const reader = new CoreShapePartsReader(
      {
        execute: ({ caller, workspace }: ListAgentsQuery) => {
          asked.push({ caller, workspace });
          return [{ id: "builder", name: "Builder", acceptsTasks: true }];
        },
      },
      {
        execute: ({ scoped }: ListTeamsQuery) => {
          asked.push({ scoped });
          return [
            {
              id: "dev",
              name: "Dev",
              description: "",
              lead: "builder",
              members: ["builder"],
              acceptsTasks: true,
            },
          ];
        },
      },
    );

    const actor = {
      kind: "agent",
      agent: "lead",
      topTask: "t1",
      project: "p1",
    } as const;

    expect(reader.usableBy(actor, "/repo")).toEqual({
      agents: ["builder"],
      teams: ["team:dev"],
    });
    expect(asked).toEqual([
      { caller: "lead", workspace: "/repo" },
      { scoped: true },
    ]);
  });
});

describe("the wired use cases", () => {
  let root = "";
  let store: SqliteDatabase | undefined;

  afterEach(() => {
    store?.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("store a shape of the server's agents and refuse an unknown one", () => {
    wireFeatures();
    root = mkdtempSync(join(tmpdir(), "shape-wiring-"));
    mkdirSync(join(root, "agents", "builder"), { recursive: true });
    writeFileSync(
      join(root, "agents", "builder", "agent.md"),
      "---\nmodel: default\ncan_message: []\n---\nYou are builder.\n",
    );
    store = new SqliteDatabase(":memory:");
    const project = fsProject(join(root, "agents"));
    const { shapes } = featuresApi({ store, project });
    const define = (json: unknown) =>
      shapes.define.execute(
        new DefineShapeCommand(by(human), json, "persistent"),
      );

    define(content());
    const problems = refusal(() =>
      define(
        content({
          name: "other",
          nodes: [
            { ...agentStep, agent: "nobody" },
            { id: "done", kind: "end", name: "done", result: "success" },
          ],
        }),
      ),
    );

    expect(places(problems)).toEqual(["node a"]);
    expect(
      shapes.list.execute(new ListShapesQuery(human)).map((s) => s.ref),
    ).toEqual(["review-loop"]);
  });
});
