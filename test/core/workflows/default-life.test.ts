// A default over its whole life in SQLite, and what a server start does.

import { join } from "node:path";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import { syncDefaultsAtStart } from "../../../src/features/workflows/adapters/in/server/sync-defaults.ts";
import { DefineShapeCommand } from "../../../src/features/workflows/commands/define-shape/define-shape.command.ts";
import { SwitchDefaultShapesCommand } from "../../../src/features/workflows/commands/switch-default-shapes/switch-default-shapes.command.ts";
import { SyncDefaultShapesCommand } from "../../../src/features/workflows/commands/sync-default-shapes/sync-default-shapes.command.ts";
import { wireFeatures } from "../../../src/main/features.ts";
import { fsProject } from "../../support/agents.ts";
import { featuresApi } from "../../support/tasks.ts";
import {
  defaultsFolder,
  defaultsWorld,
  readDefaultsFrom,
} from "./support/default-shapes.ts";
import { by, content, human, nesting } from "./support/shape-use-cases.ts";

describe("the life of a default", () => {
  let store: SqliteDatabase;
  let w: ReturnType<typeof defaultsWorld>;

  beforeAll(() => {
    wireFeatures();
  });
  beforeEach(() => {
    store = new SqliteDatabase(":memory:");
    w = defaultsWorld(store.shapes, new SqliteUnitOfWork(store));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    w.files.dispose();
    store.close();
  });

  const titled = (title: string, system = false) =>
    w.files.write("review-loop", content({ title }), { system });
  const only = (sync: ReturnType<typeof w.run>) => {
    const [d] = sync.defaults;
    return [d?.version, d?.status, d?.changes];
  };

  it("is kept from the new file to the file that is back", () => {
    titled("One");
    expect(only(w.run())).toEqual([1, "active", ["added"]]);
    titled("Two");
    expect(only(w.run())).toEqual([2, "active", ["new version"]]);
    expect(only(w.turn("review-loop", false).sync)).toEqual([
      2,
      "archived",
      ["archived"],
    ]);
    titled("Three");
    expect(only(w.run())).toEqual([3, "archived", ["new version"]]);
    expect(only(w.turn("review-loop", true).sync)).toEqual([
      3,
      "active",
      ["restored"],
    ]);
    w.files.remove("review-loop");
    expect(only(w.run())).toEqual([3, "archived", ["archived"]]);
    titled("Three");
    expect(only(w.run())).toEqual([3, "active", ["restored"]]);

    const id = w.stored("review-loop")?.id ?? "";
    expect(store.shapes.get(id, 1)?.title).toBe("One");
    expect(store.shapes.list()).toHaveLength(1);
  });

  it("keeps in the database whether the server starts it", () => {
    titled("One");
    w.run();
    titled("One", true);

    expect(only(w.run())).toEqual([1, "active", ["system on"]]);
    const id = w.stored("review-loop")?.id ?? "";
    expect(store.shapes.get(id)?.system).toBe(true);

    titled("One");
    expect(only(w.run())).toEqual([1, "active", ["system off"]]);
    expect(store.shapes.get(id)?.system).toBeFalsy();
  });

  const consoleCalls = () => {
    const spies = (["log", "warn"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    return () => {
      const calls = spies.reduce((n, spy) => n + spy.mock.calls.length, 0);
      for (const spy of spies) spy.mockClear();
      return calls;
    };
  };

  it("is logged at a start that changes something, and only then", () => {
    const logged = consoleCalls();
    titled("One");

    syncDefaultsAtStart(w.sync);
    expect(logged()).toBeGreaterThan(0);
    expect(w.stored("review-loop")?.version).toBe(1);

    syncDefaultsAtStart(w.sync);
    expect(logged()).toBe(0);
  });

  it("is logged at a start when it is broken", () => {
    const logged = consoleCalls();
    w.files.raw("review-loop.json", "{");

    syncDefaultsAtStart(w.sync);

    expect(logged()).toBeGreaterThan(0);
  });

  it("does not stop a start when the sync fails", () => {
    const logged = consoleCalls();
    const failing = {
      execute: (): never => {
        throw new Error("no folder");
      },
    };

    expect(() => syncDefaultsAtStart(failing)).not.toThrow();
    expect(logged()).toBeGreaterThan(0);
  });

  it("answers a sync and a switch in words for the human", () => {
    w.files.write("review-loop");
    w.files.write("starter", content({ name: "starter" }), { system: true });
    w.files.write("typo", content({ name: "typo", max_time: 3 }));

    expect(w.run()).toMatchInlineSnapshot(`
      {
        "defaults": [
          {
            "changes": [
              "added",
            ],
            "name": "review-loop",
            "status": "active",
            "system": false,
            "version": 1,
          },
          {
            "changes": [
              "added",
            ],
            "name": "starter",
            "status": "active",
            "system": true,
            "version": 1,
          },
        ],
        "problems": [
          {
            "name": "typo",
            "problem": "\`typo\`: its file is broken, so its content is left as it was. graph: \`max_time\` is not a field of a shape; remove it.",
          },
        ],
      }
    `);

    w.define.execute(
      new DefineShapeCommand(by(human), nesting("review-loop"), "persistent"),
    );

    expect(w.turn(null, false)).toMatchInlineSnapshot(`
      {
        "kept": [],
        "name": null,
        "on": false,
        "sync": {
          "defaults": [
            {
              "changes": [
                "archived",
              ],
              "name": "review-loop",
              "status": "archived",
              "system": false,
              "version": 1,
            },
            {
              "changes": [],
              "name": "starter",
              "status": "active",
              "system": true,
              "version": 1,
            },
          ],
          "problems": [
            {
              "name": "typo",
              "problem": "\`typo\`: its file is broken, so its content is left as it was. graph: \`max_time\` is not a field of a shape; remove it.",
            },
            {
              "name": "outer-flow",
              "problem": "\`outer-flow\` (global) no longer passes its checks, and its start is refused until it is changed: node n: No shape is named \`review-loop\`; use a listed name, or the id of an ephemeral one.",
            },
          ],
        },
        "system": [
          "starter",
        ],
      }
    `);
  });

  it("is synced and switched by the wired use cases", () => {
    const none = defaultsFolder();
    onTestFinished(() => {
      vi.restoreAllMocks();
      none.dispose();
    });
    readDefaultsFrom(none.folder);
    const project = fsProject(join(w.files.folder, "agents"));
    const { shapes } = featuresApi({ store, project });

    expect(shapes.syncDefaults.execute(new SyncDefaultShapesCommand())).toEqual(
      {
        defaults: [],
        problems: [],
      },
    );
    expect(
      shapes.switchDefaults.execute(
        new SwitchDefaultShapesCommand(human, null, false),
      ),
    ).toMatchObject({ on: false, sync: { defaults: [] } });
  });
});
