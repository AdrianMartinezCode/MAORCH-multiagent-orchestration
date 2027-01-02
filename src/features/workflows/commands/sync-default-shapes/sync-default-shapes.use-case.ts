// `sync-default-shapes`: brings the store in line with the default files and the
// switches, in one transaction. A default that cannot come in is reported and
// left as it was; being off or gone archives it all the same.
import type { Clock } from "../../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { UnreadableShapeError } from "../../domain/errors/unreadable-shape.error.ts";
import {
  leftOut,
  neededBy,
  nestedDefaults,
  sameContent,
} from "../../domain/model/default-content.ts";
import type {
  DefaultChange,
  DefaultProblem,
  DefaultResult,
  DefaultShapeFile,
  DefaultSync,
} from "../../domain/model/default-shape.ts";
import type { Graph } from "../../domain/model/graph.ts";
import type { GraphProblem } from "../../domain/model/graph-check-problem.ts";
import { Shape, type ShapeSummary } from "../../domain/model/shape.ts";
import type { ShapeDraft } from "../../domain/model/shape-request.ts";
import type { CheckShapePort } from "../../ports/in/check-shape.port.ts";
import type { SyncDefaultShapesPort } from "../../ports/in/sync-default-shapes.port.ts";
import type { DefaultShapeReader } from "../../ports/out/default-shape.reader.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import { CheckShapeQuery } from "../../queries/check-shape/check-shape.query.ts";
import type { SyncDefaultShapesCommand } from "./sync-default-shapes.command.ts";

const MAORCH = { kind: "maorch", id: "maorch" } as const;

const HUMAN = { kind: "human" } as const;

type ReadFile = Extract<DefaultShapeFile, { draft: ShapeDraft }>;

/** What is known of one default before anything is written. */
type Plan = {
  readonly name: string;
  readonly file: DefaultShapeFile | undefined;
  readonly held: ShapeSummary | undefined;
  readonly on: boolean;
  /** The `system` defaults that nest it. */
  readonly neededBy: readonly string[];
};

const told = (problems: readonly GraphProblem[]) =>
  problems.map((p) => `${p.at}: ${p.problem}`).join(" ");

const isDefault = (s: ShapeSummary) =>
  s.scope === "global" && s.origin.kind === "maorch";

export class SyncDefaultShapesUseCase implements SyncDefaultShapesPort {
  constructor(
    private readonly shapes: Pick<
      ShapeRepository,
      | "add"
      | "addVersion"
      | "get"
      | "list"
      | "setStatus"
      | "setSystem"
      | "switches"
    >,
    private readonly defaults: DefaultShapeReader,
    private readonly check: CheckShapePort,
    private readonly unitOfWork: UnitOfWork,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute(_command: SyncDefaultShapesCommand): DefaultSync {
    const files = this.defaults.all();
    return this.unitOfWork.run(() => this.sync(files));
  }

  private sync(files: readonly DefaultShapeFile[]): DefaultSync {
    const stored = this.shapes.list({ lifetimes: ["persistent"] });
    const plans = this.plans(files, stored);
    const { candidates, unfit } = this.judge(plans);
    const taken = this.taken(plans, stored);
    const { blocked, offFor } = this.blocked(plans, candidates, unfit, taken);

    const broke = this.watchUsers();
    const defaults: DefaultResult[] = [];
    const problems: DefaultProblem[] = [];
    for (const plan of plans) {
      const { name, file, held, on } = plan;
      const candidate = candidates.get(name);
      let result: DefaultResult | undefined;
      let problem: string | undefined;
      if (file && "problems" in file) {
        problem = `\`${name}\`: its file is broken, so its content is left as it was. ${told(file.problems)}`;
      } else if (unfit.has(name)) {
        problem = `\`${name}\` is left as it was: ${unfit.get(name)}.`;
      } else if (taken.has(name)) {
        problem = taken.get(name);
      } else if (blocked.has(name)) {
        problem = `\`${name}\` is left as it was: ${blocked.get(name)}.`;
      } else if (file && candidate) {
        const nested = offFor.get(name);
        result = this.store(candidate, held, file, on && !nested);
        if (nested) {
          result = { ...result, offFor: nested };
          // Switched off is as asked; a skipped one the human has to hear of.
          if (taken.has(nested)) {
            problem = `\`${name}\` is archived: it nests \`${nested}\`, which is skipped.`;
          }
        }
      }
      if (!result && held) {
        // Gone or off archives it, whatever else is wrong with it.
        const gone = !file && !this.claimed(files, name);
        result = this.leave(held, gone || (!!file && !on));
      }
      if (result) {
        const needs = plan.neededBy;
        defaults.push(
          needs.length > 0 ? { ...result, neededBy: needs } : result,
        );
      }
      if (problem) problems.push({ name, problem });
    }
    return { defaults, problems: [...problems, ...broke()] };
  }

  /** One for each file, and for each stored default without one. */
  private plans(
    files: readonly DefaultShapeFile[],
    stored: readonly ShapeSummary[],
  ): readonly Plan[] {
    const { all, named } = this.shapes.switches();
    // An active one stands for its name, should there be two.
    const held = new Map(
      stored
        .filter(isDefault)
        .sort(
          (a, b) =>
            Number(a.status === "active") - Number(b.status === "active"),
        )
        .map((s) => [s.name, s]),
    );
    const byName = new Map(files.map((f) => [f.name, f]));
    // A stored one that has no file and is archived already is nothing to do.
    const gone = [...held.values()]
      .filter((s) => s.status === "active")
      .map((s) => s.name);
    const names = [...new Set([...byName.keys(), ...gone])].sort();
    const isSystem = (name: string) => {
      const file = byName.get(name);
      if (file && "draft" in file) return file.system;
      // One whose file is gone is archived, and needs nothing.
      if (!file && !this.claimed(files, name)) return false;
      return held.get(name)?.system === true;
    };
    // The file's graph, or the stored one, which stays in use without it.
    const nests = (name: string) => {
      const file = byName.get(name);
      if (file && "draft" in file) return nestedDefaults(file.draft.graph);
      const own = held.get(name);
      return own?.status === "active" ? this.storedNests(own.id) : [];
    };
    const needed = neededBy(names.filter(isSystem), nests);
    return names.map((name) => {
      const needs = needed.get(name) ?? [];
      const on = isSystem(name) || needs.length > 0 || (named.get(name) ?? all);
      const file = byName.get(name);
      return { name, file, held: held.get(name), on, neededBy: needs };
    });
  }

  private storedNests(id: string): readonly string[] {
    try {
      const stored = this.shapes.get(id);
      return stored ? nestedDefaults(stored.graph) : [];
    } catch (e) {
      if (!(e instanceof UnreadableShapeError)) throw e;
      return [];
    }
  }

  /** Whether a broken file says it is the default `name`. */
  private claimed(files: readonly DefaultShapeFile[], name: string): boolean {
    return files.some((f) => "problems" in f && f.declared === name);
  }

  /**
   * The read files as shapes, and those among them that do not pass their checks
   * together, whatever is switched on.
   */
  private judge(plans: readonly Plan[]) {
    const candidates = new Map<string, Shape>();
    for (const { file, held } of plans) {
      if (!file || !("draft" in file)) continue;
      candidates.set(file.name, this.candidate(file, held));
    }
    const graphs = new Map(
      [...candidates].map(([name, shape]) => [name, shape.graph]),
    );
    const unfit = new Map<string, string>();
    let failed = true;
    while (failed) {
      leftOut(graphs, unfit, (n) =>
        graphs.has(n) ? "cannot come in" : "is broken or no default",
      );
      const among = [...candidates]
        .filter(([name]) => !unfit.has(name))
        .map(([, shape]) => shape);
      const found = among.flatMap((shape) => {
        const { problems } = this.check.execute(
          new CheckShapeQuery(HUMAN, shape, undefined, among),
        );
        return problems.length > 0 ? [[shape.name, told(problems)]] : [];
      });
      for (const [name, why] of found) unfit.set(name as string, why as string);
      failed = found.length > 0;
    }
    return { candidates, unfit };
  }

  private candidate(file: ReadFile, held: ShapeSummary | undefined): Shape {
    return Shape.create({
      ...file.draft,
      id: held?.id ?? this.ids.uuid(),
      scope: "global",
      lifetime: "persistent",
      status: "active",
      ...(file.system ? { system: true as const } : {}),
      ...this.author(),
    });
  }

  private author() {
    const at = new Date(this.clock.now()).toISOString();
    return {
      origin: MAORCH,
      madeBy: { agent: null, task: null, at },
      tainted: false,
    };
  }

  /** The defaults that are on and whose name a shape of someone else has. */
  private taken(
    plans: readonly Plan[],
    stored: readonly ShapeSummary[],
  ): ReadonlyMap<string, string> {
    return new Map(
      plans.flatMap(({ name, file, on }) => {
        const holder = stored.find(
          (s) =>
            s.name === name &&
            s.scope === "global" &&
            !isDefault(s) &&
            (s.status === "active" || s.status === "draft"),
        );
        if (!file || !on || !holder) return [];
        return [
          [
            name,
            `\`${name}\` is skipped: a shape of the ${holder.origin.kind} \`${holder.origin.id}\` (${holder.id}) already has the name in the scope \`global\`. Switch the default off, or archive that shape and give it another name.`,
          ],
        ];
      }),
    );
  }

  /**
   * The defaults that are on and nest, at any level, one that is off or skipped.
   * Those of `offFor` are archived with it; a `system` one, or one it needs, is
   * `blocked`: left as it was. One that is off may nest anything.
   */
  private blocked(
    plans: readonly Plan[],
    candidates: ReadonlyMap<string, Shape>,
    unfit: ReadonlyMap<string, string>,
    taken: ReadonlyMap<string, string>,
  ) {
    const byName = new Map(plans.map((p) => [p.name, p]));
    const graphs = new Map<string, Graph>(
      [...candidates]
        .filter(([name]) => !unfit.has(name))
        .map(([name, shape]) => [name, shape.graph]),
    );
    const blocked = new Map<string, string>();
    const offFor = new Map<string, string>();
    const stopped = (n: string) =>
      !byName.get(n)?.on || taken.has(n) || blocked.has(n) || offFor.has(n);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [name, graph] of graphs) {
        const plan = byName.get(name);
        if (!plan?.on || blocked.has(name) || offFor.has(name)) continue;
        const nested = nestedDefaults(graph).find(stopped);
        if (nested === undefined) continue;
        const { file, neededBy: needs } = plan;
        if ((file && "draft" in file && file.system) || needs.length > 0) {
          const why = !byName.get(nested)?.on
            ? "is off"
            : taken.has(nested)
              ? "is skipped"
              : "cannot be active";
          blocked.set(name, `it nests \`${nested}\`, which ${why}`);
        } else {
          offFor.set(name, nested);
        }
        grew = true;
      }
    }
    return { blocked, offFor };
  }

  /** Writes a default that may come in, and says what that changed. */
  private store(
    candidate: Shape,
    held: ShapeSummary | undefined,
    file: ReadFile,
    on: boolean,
  ): DefaultResult {
    const status = on ? "active" : "archived";
    const changes: DefaultChange[] = [];
    let version = 1;
    if (!held) {
      this.shapes.add({ ...candidate, status } as Shape);
      changes.push("added");
    } else {
      version = held.version;
      if (!this.holds(held, file.draft)) {
        const { name: _, ...content } = file.draft;
        // The summary stands for the shape: the change brings the whole content.
        const next = Shape.newVersion(held as Shape, {
          ...content,
          ...this.author(),
        });
        this.shapes.addVersion(next);
        version = next.version;
        changes.push("new version");
      }
      if ((held.system === true) !== file.system) {
        this.shapes.setSystem(held.id, file.system);
        changes.push(file.system ? "system on" : "system off");
      }
      if (held.status !== status) {
        this.shapes.setStatus({ ...held, version }, status);
        changes.push(on ? "restored" : "archived");
      }
    }
    const { name, system } = file;
    return { name, version, status, system, changes };
  }

  /** Whether the latest stored version already says what the file says. */
  private holds(held: ShapeSummary, draft: ShapeDraft): boolean {
    try {
      const stored = this.shapes.get(held.id);
      return !!stored && sameContent(stored, draft);
    } catch (e) {
      if (!(e instanceof UnreadableShapeError)) throw e;
      return false;
    }
  }

  /** A stored default whose content stays, archived when it is gone or off. */
  private leave(held: ShapeSummary, archive: boolean): DefaultResult {
    const archives = archive && held.status === "active";
    if (archives) this.shapes.setStatus(held, "archived");
    const { name, version } = held;
    return {
      name,
      version,
      status: archives || held.status === "archived" ? "archived" : "active",
      system: held.system === true,
      changes: archives ? ["archived"] : [],
    };
  }

  /**
   * Notes which shapes of others fail their checks now; the answer tells those
   * that fail in a new way once the writes are done. They are stored anyway,
   * since the code has moved on, and their start checks again.
   */
  private watchUsers(): () => readonly DefaultProblem[] {
    const before = new Set(this.failing().map((f) => f.problem));
    return () => this.failing().filter((f) => !before.has(f.problem));
  }

  private failing(): readonly DefaultProblem[] {
    const active = this.shapes.list({
      statuses: ["active"],
      lifetimes: ["persistent"],
    });
    return active
      .filter((s) => !isDefault(s))
      .flatMap((s) => {
        let shape: Shape | null;
        try {
          shape = this.shapes.get(s.id);
        } catch (e) {
          if (!(e instanceof UnreadableShapeError)) throw e;
          return [];
        }
        if (!shape || nestedDefaults(shape.graph).length === 0) return [];
        const { problems } = this.check.execute(
          new CheckShapeQuery(HUMAN, shape),
        );
        if (problems.length === 0) return [];
        const problem = `\`${s.name}\` (${s.scope}) no longer passes its checks, and its start is refused until it is changed: ${told(problems)}`;
        return [{ name: s.name, problem }];
      });
  }
}
