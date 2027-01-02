// The questions of `human` steps, in memory. A question to the caller makes the
// owner's task wait for input, and closing it makes the task work again.

import type { QuestionSeen } from "../../../../src/features/workflows/domain/model/engine-plan.ts";
import type {
  StepQuestionAsk,
  StepQuestionGateway,
} from "../../../../src/features/workflows/ports/out/step-question.gateway.ts";
import type { InMemoryOwnerTasks } from "./engine-fakes.ts";

export type FakeQuestion = StepQuestionAsk & {
  readonly id: string;
  seen: QuestionSeen;
};

export class FakeStepQuestions implements StepQuestionGateway {
  /** Every question that was asked, in order. */
  readonly asked: FakeQuestion[] = [];
  readonly withdrawn: string[] = [];
  readonly announced: string[] = [];

  constructor(private readonly ownerTasks: InMemoryOwnerTasks) {}

  ask(ask: StepQuestionAsk) {
    const id = `q-${this.asked.length + 1}`;
    this.asked.push({ ...ask, id, seen: { status: "open" } });
    if (ask.to === "caller") this.move(ask.owner.task, "input-required");
    return {
      id,
      announce: () => {
        this.announced.push(id);
      },
    };
  }

  askedOf(id: string): "human" | "caller" {
    return this.get(id).to;
  }

  read(_ownerTask: string, id: string): QuestionSeen {
    return this.get(id).seen;
  }

  withdraw(_ownerTask: string, id: string) {
    const question = this.get(id);
    if (question.seen.status === "open") {
      this.withdrawn.push(id);
      this.close(question, { status: "dismissed" });
    }
    return () => {};
  }

  /** The questions nobody has answered or taken back. */
  open(): readonly FakeQuestion[] {
    return this.asked.filter((q) => q.seen.status === "open");
  }

  /** The person answers the open question, or the one named. */
  answer(text: string, id = this.open()[0]?.id ?? ""): void {
    this.close(this.get(id), { status: "answered", answer: text });
  }

  /** The question is closed without an answer. */
  dismiss(id = this.open()[0]?.id ?? ""): void {
    this.close(this.get(id), { status: "dismissed" });
  }

  private close(question: FakeQuestion, seen: QuestionSeen): void {
    question.seen = seen;
    if (question.to === "caller") this.move(question.owner.task, "working");
  }

  private get(id: string): FakeQuestion {
    const found = this.asked.find((q) => q.id === id);
    if (!found) throw new Error(`no question ${id}`);
    return found;
  }

  private move(taskId: string, state: "input-required" | "working"): void {
    const task = this.ownerTasks.find(taskId);
    if (
      !task ||
      (task.state !== "working" && task.state !== "input-required")
    ) {
      return;
    }
    this.ownerTasks.tasks.set(taskId, { ...task, state });
  }
}
