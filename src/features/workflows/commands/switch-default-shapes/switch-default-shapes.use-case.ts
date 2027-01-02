// `switch-default-shapes`: turns all defaults or one of them on or off, then
// syncs, in one transaction.
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ShapeRefusedError } from "../../domain/errors/shape-refused.error.ts";
import type { DefaultSwitched } from "../../domain/model/default-shape.ts";
import type { SwitchDefaultShapesPort } from "../../ports/in/switch-default-shapes.port.ts";
import type { SyncDefaultShapesPort } from "../../ports/in/sync-default-shapes.port.ts";
import type { DefaultShapeReader } from "../../ports/out/default-shape.reader.ts";
import type { ShapeRepository } from "../../ports/out/shape.repository.ts";
import { SyncDefaultShapesCommand } from "../sync-default-shapes/sync-default-shapes.command.ts";
import type { SwitchDefaultShapesCommand } from "./switch-default-shapes.command.ts";

export class SwitchDefaultShapesUseCase implements SwitchDefaultShapesPort {
  constructor(
    private readonly shapes: Pick<ShapeRepository, "setSwitch" | "switches">,
    private readonly defaults: DefaultShapeReader,
    private readonly sync: SyncDefaultShapesPort,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: SwitchDefaultShapesCommand): DefaultSwitched {
    return this.unitOfWork.run(() => this.turn(command));
  }

  private turn({
    actor,
    name,
    on,
  }: SwitchDefaultShapesCommand): DefaultSwitched {
    if (actor.kind !== "human") {
      const problem = "Only the human switches the defaults; ask them to.";
      throw new ShapeRefusedError([{ at: "actor", problem }]);
    }
    const names = this.defaults.all().map((f) => f.name);
    if (name !== null && !names.includes(name)) {
      const there =
        names.length > 0
          ? `the defaults are ${names.map((n) => `\`${n}\``).join(", ")}`
          : "there are no defaults";
      const problem = `No default is named \`${name}\`; ${there}.`;
      throw new ShapeRefusedError([{ at: "name", problem }]);
    }
    this.shapes.setSwitch(name, on);
    const { named } = this.shapes.switches();
    const kept =
      name === null
        ? names.flatMap((n) =>
            named.get(n) === !on ? [{ name: n, on: !on }] : [],
          )
        : [];
    const sync = this.sync.execute(new SyncDefaultShapesCommand());
    const system = sync.defaults
      .filter(
        (d) =>
          !on &&
          d.system &&
          d.status === "active" &&
          (name === null || d.name === name),
      )
      .map((d) => d.name);
    return { name, on, kept, system, sync };
  }
}
