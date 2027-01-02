// `read-plugin-shapes`: each workflow of a plugin as the shape it would be
// stored as, checked like an agent's, or why there is none. Writes nothing.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type {
  PluginShapeFile,
  PluginShapes,
} from "../../domain/model/plugin-shape.ts";
import { Shape } from "../../domain/model/shape.ts";
import type { CheckShapePort } from "../../ports/in/check-shape.port.ts";
import type { ReadPluginShapesPort } from "../../ports/in/read-plugin-shapes.port.ts";
import type { PluginShapeReader } from "../../ports/out/plugin-shape.reader.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import { CheckShapeQuery } from "../check-shape/check-shape.query.ts";
import type { ReadPluginShapesQuery } from "./read-plugin-shapes.query.ts";

const HUMAN = { kind: "human" } as const;

export class ReadPluginShapesUseCase implements ReadPluginShapesPort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "list">,
    private readonly plugins: PluginShapeReader,
    /**
     * The check, with `also` there besides the listed agents and teams: those of
     * a plugin that is validated and not loaded yet.
     */
    private readonly checkWith: (also?: PluginShapes["own"]) => CheckShapePort,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ repo }: ReadPluginShapesQuery): readonly PluginShapes[] {
    const loaded = this.plugins.all();
    if (repo === undefined) return loaded.map((p) => this.judge(p));
    const one = this.plugins.of(repo);
    if (!one) return [];
    // The listing knows the agents of a loaded plugin only.
    const there = loaded.some((p) => p.root === one.root);
    return [this.judge(one, there ? undefined : one.own)];
  }

  /**
   * The drafts that pass their checks together. One that fails is left out and
   * the rest checked again, since one of them may nest it.
   */
  private judge(read: PluginShapes, also?: PluginShapes["own"]): PluginShapes {
    const { plugin, files } = read;
    const check = this.checkWith(also);
    // A plugin names no shape of another plugin, and its own as they are now.
    const others = this.shapes.list().filter((s) => s.origin.kind !== "plugin");
    const candidates = new Map(
      files.flatMap((file) =>
        "draft" in file ? [[file.ref, this.candidate(plugin, file)]] : [],
      ),
    );
    const judged = new Map<string, PluginShapeFile>(
      files.map((f) => [f.ref, f]),
    );
    let failed = true;
    while (failed) {
      failed = false;
      const among = [...others, ...candidates.values()] as Shape[];
      for (const [ref, shape] of [...candidates]) {
        const { problems } = check.execute(
          new CheckShapeQuery(HUMAN, shape, undefined, among),
        );
        if (problems.length === 0) continue;
        const { name, path } = judged.get(ref) as PluginShapeFile;
        judged.set(ref, { name, ref, path, problems });
        candidates.delete(ref);
        failed = true;
      }
    }
    return { ...read, files: [...judged.values()] };
  }

  private candidate(
    plugin: string,
    { draft }: Extract<PluginShapeFile, { draft: unknown }>,
  ): Shape {
    return Shape.create({
      ...draft,
      id: this.ids.uuid(),
      scope: `plugin:${plugin}`,
      lifetime: "persistent",
      status: "active",
      origin: { kind: "plugin", id: plugin },
      madeBy: {
        agent: null,
        task: null,
        at: new Date(this.clock.now()).toISOString(),
      },
      tainted: false,
    });
  }
}
