import type { IdGenerator } from "../../../src/core/shared/id.generator.ts";

export class FakeIds implements Pick<IdGenerator, "taskId" | "approvalId"> {
  private taken = 0;
  private approvals = 0;

  constructor(private readonly onTake?: () => void) {}

  taskId(): string {
    this.onTake?.();
    this.taken += 1;
    return `t_${this.taken}`;
  }

  /** `00000001`, `00000002`, ... */
  approvalId(): string {
    this.approvals += 1;
    return String(this.approvals).padStart(8, "0");
  }
}
