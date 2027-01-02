// `list-default-shapes`: every default with its switch and what the store holds,
// without changing anything.
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import {
  neededBy,
  nestedDefaults,
} from "../../domain/model/default-content.ts";
import type {
  DefaultShapeFile,
  DefaultState,
} from "../../domain/model/default-shape.ts";
import type { ShapeSummary } from "../../domain/model/shape.ts";
import type { ListDefaultShapesPort } from "../../ports/in/list-default-shapes.port.ts";
import type { DefaultShapeReader } from "../../ports/out/default-shape.reader.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import type { ListDefaultShapesQuery } from "./list-default-shapes.query.ts";

export class ListDefaultShapesUseCase implements ListDefaultShapesPort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "get" | "list" | "switches">,
    private readonly defaults: DefaultShapeReader,
  ) {}

  execute(_query: ListDefaultShapesQuery): readonly DefaultState[] {
    const files = new Map(this.defaults.all().map((f) => [f.name, f]));
    // An active one stands for its name, should there be two.
    const held = new Map(
      this.shapes
        .list({ lifetimes: ["persistent"] })
        .filter((s) => s.scope === "global" && s.origin.kind === "maorch")
        .sort(
          (a, b) =>
            Number(a.status === "active") - Number(b.status === "active"),
        )
        .map((s) => [s.name, s]),
    );
    const names = [...new Set([...files.keys(), ...held.keys()])].sort();
    const nests = (name: string) =>
      this.nestedBy(files.get(name), held.get(name));
    const isSystem = (name: string) => {
      const file = files.get(name);
      return file && "draft" in file
        ? file.system
        : held.get(name)?.system === true;
    };
    const needed = neededBy(names.filter(isSystem), nests);
    const { all, named } = this.shapes.switches();
    const active = (name: string) => held.get(name)?.status === "active";

    return names.map((name) => {
      const own = held.get(name);
      return {
        name,
        status: !own ? "missing" : active(name) ? "active" : "archived",
        version: own?.version ?? null,
        system: isSystem(name),
        switchedOn: named.get(name) ?? all,
        neededBy: [...(needed.get(name) ?? [])],
        offFor: active(name)
          ? null
          : (nests(name).find((n) => !active(n)) ?? null),
      };
    });
  }

  /** What the version in use nests: the stored one, or the file's without it. */
  private nestedBy(
    file: DefaultShapeFile | undefined,
    held: ShapeSummary | undefined,
  ): readonly string[] {
    if (held) {
      try {
        const stored = this.shapes.get(held.id);
        if (stored) return nestedDefaults(stored.graph);
      } catch (e) {
        if (!(e instanceof UnreadableShapeError)) throw e;
      }
    }
    return file && "draft" in file ? nestedDefaults(file.draft.graph) : [];
  }
}
