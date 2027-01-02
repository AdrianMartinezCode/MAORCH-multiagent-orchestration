// `sync-plugin-shapes`: stores the shapes of the loaded plugins, a new version
// only of a changed one, and archives those that are gone. Each is written
// apart, so one that fails stops no other.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import { sameContent } from "../../domain/model/default-content.ts";
import type { PluginSync } from "../../domain/model/plugin-shape.ts";
import { Shape, type ShapeSummary } from "../../domain/model/shape.ts";
import type { ShapeDraft } from "../../domain/model/shape-request.ts";
import type { ReadPluginShapesPort } from "../../ports/in/read-plugin-shapes.port.ts";
import type { SyncPluginShapesPort } from "../../ports/in/sync-plugin-shapes.port.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import { ReadPluginShapesQuery } from "../../queries/read-plugin-shapes/read-plugin-shapes.query.ts";
import type { SyncPluginShapesCommand } from "./sync-plugin-shapes.command.ts";

type Change = PluginSync["changes"][number]["change"];

export class SyncPluginShapesUseCase implements SyncPluginShapesPort {
  constructor(
    private readonly shapes: Pick<
      ShapeRepository,
      "add" | "addVersion" | "get" | "list" | "setStatus"
    >,
    private readonly read: ReadPluginShapesPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(_command: SyncPluginShapesCommand): PluginSync {
    const plugins = this.read.execute(new ReadPluginShapesQuery());
    const stored = this.shapes
      .list({ lifetimes: ["persistent"] })
      .filter((s) => s.origin.kind === "plugin");
    const changes: PluginSync["changes"][number][] = [];
    const problems: PluginSync["problems"][number][] = [];
    const write = (shape: string, work: () => readonly Change[]) => {
      try {
        const done = this.unitOfWork.run(work);
        changes.push(...done.map((change) => ({ shape, change })));
      } catch (e) {
        problems.push({ shape, problem: (e as Error).message });
      }
    };

    const there = new Set<string>();
    for (const { plugin, files } of plugins) {
      for (const file of files) {
        there.add(`${plugin} ${file.ref}`);
        if ("problems" in file) {
          const told = file.problems.map((p) => `${p.at}: ${p.problem}`);
          problems.push({ shape: file.ref, problem: told.join(" ") });
          continue;
        }
        const held = stored.find(
          (s) => s.name === file.ref && s.origin.id === plugin,
        );
        write(file.ref, () => this.store(plugin, file.draft, held));
      }
    }
    for (const held of stored) {
      if (there.has(`${held.origin.id} ${held.name}`)) continue;
      if (held.status !== "active") continue;
      write(held.name, () => {
        this.shapes.setStatus(held, "archived");
        return ["archived"];
      });
    }
    return { changes, problems };
  }

  private store(
    plugin: string,
    draft: ShapeDraft,
    held: ShapeSummary | undefined,
  ): readonly Change[] {
    const author = {
      origin: { kind: "plugin", id: plugin } as const,
      madeBy: {
        agent: null,
        task: null,
        at: new Date(this.clock.now()).toISOString(),
      },
      tainted: false,
    };
    if (!held) {
      this.shapes.add(
        Shape.create({
          ...draft,
          ...author,
          id: this.ids.uuid(),
          scope: `plugin:${plugin}`,
          lifetime: "persistent",
          status: "active",
        }),
      );
      return ["added"];
    }
    const changes: Change[] = [];
    let { version } = held;
    if (!this.holds(held, draft)) {
      const { name: _, ...content } = draft;
      // The summary stands for the shape: the change brings the whole content.
      const next = Shape.newVersion(held as Shape, { ...content, ...author });
      this.shapes.addVersion(next);
      version = next.version;
      changes.push("new version");
    }
    if (held.status !== "active") {
      this.shapes.setStatus({ ...held, version }, "active");
      changes.push("restored");
    }
    return changes;
  }

  private holds(held: ShapeSummary, draft: ShapeDraft): boolean {
    try {
      const stored = this.shapes.get(held.id);
      return !!stored && sameContent(stored, draft);
    } catch (e) {
      if (!(e instanceof UnreadableShapeError)) throw e;
      return false;
    }
  }
}
