import type { Ids } from "../../../src/ports/ids.ts";

export class FakeIds implements Pick<Ids, "taskId"> {
  private taken = 0;

  constructor(private readonly onTake?: () => void) {}

  taskId(): string {
    this.onTake?.();
    this.taken += 1;
    return `t_${this.taken}`;
  }
}
