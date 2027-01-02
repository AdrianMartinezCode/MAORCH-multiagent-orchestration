import { ShapeConflictError } from "../../../src/features/workflows/domain/errors/shape-conflict.error.ts";
import { ShapeNameTakenError } from "../../../src/features/workflows/domain/errors/shape-name-taken.error.ts";
import type {
  Shape,
  ShapeScope,
  ShapeStatus,
  ShapeSummary,
} from "../../../src/features/workflows/domain/model/shape.ts";
import type { ShapeVersion } from "../../../src/features/workflows/domain/model/shape-request.ts";
import type {
  DefaultSwitches,
  FoundShapes,
  ShapeFilter,
  ShapeRepository,
} from "../../../src/features/workflows/ports/out/shape.repository.ts";

const inOrder = (a: Shape | ShapeSummary, b: Shape | ShapeSummary) => {
  const key = (s: Shape | ShapeSummary) => [s.name, s.scope, s.id].join("\0");
  return key(a) < key(b) ? -1 : 1;
};

const holdsName = (s: Pick<Shape, "lifetime" | "status">) =>
  s.lifetime === "persistent" &&
  (s.status === "active" || s.status === "draft");

const summary = ({ graph, ...rest }: Shape): ShapeSummary => rest;

export class InMemoryShapeRepository implements ShapeRepository {
  /** Every version of each shape; the status of the last is the shape's. */
  private readonly rows = new Map<string, Shape[]>();
  private all = true;
  private readonly named = new Map<string, boolean>();

  add(shape: Shape): void {
    if (this.rows.has(shape.id)) throw new Error(`shape ${shape.id} exists`);
    this.checkName(shape, shape.status);
    this.rows.set(shape.id, [structuredClone(shape)]);
  }

  addVersion(next: Shape): void {
    const held = this.latest(next.id);
    if (held?.version !== next.version - 1 || held.status !== next.status) {
      throw new ShapeConflictError(next.id);
    }
    this.rows.get(next.id)?.push(structuredClone(next));
  }

  setStatus(
    read: Pick<ShapeSummary, "id" | "version" | "status">,
    status: ShapeStatus,
  ): void {
    const held = this.latest(read.id);
    if (held?.version !== read.version || held.status !== read.status) {
      throw new ShapeConflictError(read.id);
    }
    this.checkName(held, status);
    const versions = this.rows.get(read.id) ?? [];
    versions[versions.length - 1] = { ...held, status } as Shape;
  }

  setSystem(id: string, system: boolean): void {
    const versions = (this.rows.get(id) ?? []).map(
      ({ system: _, ...rest }) =>
        (system ? { ...rest, system } : rest) as Shape,
    );
    if (versions.length > 0) this.rows.set(id, versions);
  }

  get(id: string, version?: number): Shape | null {
    const held = this.latest(id);
    const asked = version
      ? this.rows.get(id)?.find((s) => s.version === version)
      : held;
    return held && asked
      ? structuredClone({ ...asked, status: held.status } as Shape)
      : null;
  }

  versions(id: string): ShapeVersion[] {
    return (this.rows.get(id) ?? [])
      .map(({ version, origin, madeBy }) => ({ version, origin, madeBy }))
      .reverse();
  }

  findByName(name: string, scope?: ShapeScope): FoundShapes {
    const shapes = this.heads().filter(
      (s) =>
        s.lifetime === "persistent" &&
        s.name === name &&
        (!scope || s.scope === scope),
    );
    return { shapes: structuredClone(shapes), unreadable: [] };
  }

  list({ seenFrom, statuses, lifetimes }: ShapeFilter = {}): ShapeSummary[] {
    return this.heads()
      .filter(
        (s) =>
          !seenFrom ||
          (s.lifetime === "ephemeral"
            ? s.topTask === seenFrom.topTask
            : !s.scope.startsWith("project:") ||
              s.scope === `project:${seenFrom.project}`),
      )
      .filter((s) => !statuses || statuses.includes(s.status))
      .filter((s) => !lifetimes || lifetimes.includes(s.lifetime))
      .map((s) => structuredClone(summary(s)));
  }

  ephemeralOf(topTask: string): ShapeSummary[] {
    return this.list({ lifetimes: ["ephemeral"] }).filter(
      (s) => s.topTask === topTask,
    );
  }

  switches(): DefaultSwitches {
    return { all: this.all, named: new Map(this.named) };
  }

  setSwitch(name: string | null, on: boolean): void {
    if (name === null) this.all = on;
    else this.named.set(name, on);
  }

  private latest(id: string): Shape | undefined {
    return this.rows.get(id)?.at(-1);
  }

  private heads(): Shape[] {
    return [...this.rows.keys()]
      .flatMap((id) => this.latest(id) ?? [])
      .sort(inOrder);
  }

  private checkName(shape: Shape, status: ShapeStatus): void {
    const { id, name, scope, lifetime } = shape;
    if (!holdsName({ lifetime, status })) return;
    const taken = this.heads().some(
      (s) =>
        s.id !== id && s.name === name && s.scope === scope && holdsName(s),
    );
    if (taken) throw new ShapeNameTakenError(name, scope);
  }
}
