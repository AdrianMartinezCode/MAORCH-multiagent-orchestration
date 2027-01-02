import { describe, expect, it } from "vitest";
import { CancelRunCommand } from "../../../src/features/workflows/commands/cancel-run/cancel-run.command.ts";
import { ExpireShapesCommand } from "../../../src/features/workflows/commands/expire-shapes/expire-shapes.command.ts";
import { StartRunCommand } from "../../../src/features/workflows/commands/start-run/start-run.command.ts";
import { GetRunQuery } from "../../../src/features/workflows/queries/get-run/get-run.query.ts";
import { runWorld } from "./support/engine-fakes.ts";
import { advance, done, startIn, type World } from "./support/engine-run.ts";
import { defined, outer, simple } from "./support/nested.ts";
import { ephemeral, persistent } from "./support/shapes.ts";

const expire = (w: World) => w.expire.execute(new ExpireShapesCommand());
const statuses = (w: World, ...ids: string[]) =>
  ids.map((id) => w.shapes.get(id)?.status);

/** The top task of `t1`'s tree has ended. */
const end = (w: World) => w.ownerTasks.put({ state: "completed" });

const start = (w: World, ref: string) =>
  w.start.execute(
    new StartRunCommand(
      { agent: "builder", task: "t1", project: "p1" },
      { kind: "shape", ref },
    ),
  );

describe("expiring shapes", () => {
  it("expires the ephemeral shapes of the ended trees once", () => {
    const w = runWorld();
    w.ownerTasks.put({ id: "t2", topTask: "t2" });
    w.shapes.add(ephemeral());
    w.shapes.add(ephemeral({ id: "e2", topTask: "t2" }));
    w.shapes.add(persistent());

    expect(expire(w)).toBe(0);
    end(w);

    expect(expire(w)).toBe(1);
    expect(expire(w)).toBe(0);
    expect(statuses(w, "e1", "e2", "s1")).toEqual([
      "expired",
      "active",
      "active",
    ]);
  });

  it("waits while an open run has the shape, or nests it", async () => {
    const w = runWorld();
    const inner = defined(w, "inner-flow", simple());
    const id = await startIn(w, outer(inner));
    const own = w.runs.get(id)?.shape.id ?? "";
    end(w);

    expect(expire(w)).toBe(0);
    expect(statuses(w, own, inner)).toEqual(["active", "active"]);

    w.cancel.execute(new CancelRunCommand(id, "human"));

    expect(expire(w)).toBe(2);
  });

  it("is done by the timer once the run is over", async () => {
    const w = runWorld();
    const id = await startIn(w);
    const shape = w.runs.get(id)?.shape.id ?? "";
    await advance(w);
    done(w, "a");
    end(w);

    await w.advanceOpen.execute();
    await w.advanceOpen.execute();

    expect(statuses(w, shape)).toEqual(["expired"]);
  });

  it("can then not be started, and stays readable through its runs", async () => {
    const w = runWorld();
    const id = await startIn(w);
    const shape = w.runs.get(id)?.shape.id ?? "";
    await advance(w);
    done(w, "a");
    await advance(w);
    end(w);
    expire(w);
    w.ownerTasks.put();

    const answer = await start(w, shape);

    expect(answer.kind).toBe("refused");
    expect(w.shapes.get(shape, 1)?.graph.nodes).not.toHaveLength(0);
    const record = w.getRun.execute(new GetRunQuery(id, "human"));
    expect(record.revisions[0]?.graph).toEqual(w.shapes.get(shape, 1)?.graph);
  });
});
