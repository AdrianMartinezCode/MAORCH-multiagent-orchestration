// Giving feedback on a finished task (ADR 0126), for outside sessions over
// agentbus and the human over HTTP and the CLI. Feedback that asks for
// something (not a plain good rating) becomes a triage task for the agent
// with handles_feedback, in the giver's own task tree, so the giver follows it.

import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type { ListAgentSpecsPort } from "../../../core/agent/ports/in/list-agent-specs.port.ts";
import { ListAgentSpecsQuery } from "../../../core/agent/queries/list-agent-specs/list-agent-specs.query.ts";
import type { Caller } from "../../../core/shared/caller.ts";
import { DomainError } from "../../../core/shared/domain.error.ts";
import { CreateTaskCommand } from "../../../core/task/commands/create-task/create-task.command.ts";
import { TaskNotFoundError } from "../../../core/task/domain/errors/task-not-found.error.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import { GetTaskQuery } from "../../../core/task/queries/get-task/get-task.query.ts";
import type {
  Repositories,
  Transactional,
} from "../../../ports/store/store.ts";
import type { FeatureDeps } from "../../feature-deps.ts";
import { TriageRunningError } from "../domain/errors/triage-running.error.ts";
import {
  asksForSomething,
  categoriesOf,
  checkEnded,
  checkNotTrial,
  checkSubtask,
  givenEvent,
  ratingOf,
  sourceOf,
  statusOf,
  text,
} from "../domain/model/feedback-draft.ts";
import { handlesFeedback } from "../domain/model/handles-feedback.ts";
import { nextStep, triageInput } from "../domain/model/triage-request.ts";
import type { FeedbackRepos } from "../ports/out/feedback.repository.ts";
import { type FeedbackView, feedbackView } from "./view.ts";

export { TEXT_MAX } from "../domain/model/feedback-draft.ts";

export type GiveFeedback = {
  taskId: string;
  rating: unknown;
  categories?: unknown;
  comment?: unknown;
  expected?: unknown;
  source?: unknown;
  /** The human's words a reaction rating was read from; kept when a confirmation gives it again (ADR 0172). */
  quote?: string;
  /** Store it as noted and start no triage, whatever it says: a confirmed good rating (ADR 0172). */
  noTriage?: boolean;
};

export type GivenFeedback = {
  feedback: FeedbackView;
  /** What happens next, in one sentence for the giver. */
  next: string;
  /** The triage task, which the giver follows like its own. */
  triageTask?: Task;
};

/** The agent that triages feedback: the first with handles_feedback, by id. */
export function feedbackAgent(agents: {
  listSpecs: ListAgentSpecsPort;
}): AgentId | null {
  const specs = agents.listSpecs.execute(new ListAgentSpecsQuery());
  return specs.find(handlesFeedback)?.id ?? null;
}

/** The task, if `caller` may rate it: its own tree, or any task for the human. */
function ratedTask(deps: FeatureDeps, caller: Caller, id: string): Task {
  if (caller !== "human") {
    return deps.tasks.getTask.execute(new GetTaskQuery(caller, id, 0)).task;
  }
  const task = deps.store.tasks.get(id);
  if (!task) throw new TaskNotFoundError(id, { ofCaller: false });
  return task;
}

/**
 * Stores the caller's feedback on a finished task (replacing its earlier one)
 * and starts its triage when it asks for something.
 */
export async function giveFeedback(
  deps: FeatureDeps,
  caller: Caller,
  req: GiveFeedback,
): Promise<GivenFeedback> {
  const { store } = deps;
  const task = ratedTask(deps, caller, req.taskId);
  checkEnded(task);
  const rating = ratingOf(req.rating);
  const source = sourceOf(req.source);
  const comment = text(req.comment, "comment");
  const expected = text(req.expected, "expected");
  const categories = categoriesOf(req.categories);
  const earlier = store.feedback.of(task.id, caller);
  const running = earlier?.triageTaskId
    ? store.tasks.get(earlier.triageTaskId)
    : null;
  if (running && !Task.isFinal(running.state)) {
    throw new TriageRunningError(earlier?.id, running.id);
  }
  const asks = asksForSomething({
    rating,
    comment,
    expected,
    noTriage: req.noTriage,
  });
  const fb = store.transaction(() => {
    const f = store.feedback.upsert({
      taskId: task.id,
      agent: task.agent,
      givenBy: caller,
      source,
      rating,
      categories,
      ...(comment && { comment }),
      ...(expected && { expected }),
      ...(req.quote && { quote: req.quote }),
      status: asks ? "new" : "noted",
    });
    store.tasks.append(
      task.id,
      "feedback.given",
      givenEvent(f, earlier !== null),
    );
    return f;
  });
  if (!asks) {
    return {
      feedback: feedbackView(store, fb),
      next: nextStep.noted(req.noTriage),
    };
  }
  const curator = feedbackAgent(deps.agents);
  if (!curator) {
    return { feedback: feedbackView(store, fb), next: nextStep.noCurator };
  }
  try {
    const triage = await deps.tasks.createTask.execute(
      new CreateTaskCommand(caller, curator, triageInput(fb, task)),
    );
    const f = store.feedback.setTriage(fb.id, triage.id, "triaging");
    return {
      feedback: feedbackView(store, f),
      next: nextStep.triaging(curator, triage.id, task.agent),
      triageTask: triage,
    };
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    return {
      feedback: feedbackView(store, fb),
      next: nextStep.notStarted(e.message),
    };
  }
}

/** Who requested the root of the task's tree; undefined when the task does not exist. */
function rootRequester(
  store: Pick<Repositories, "tasks">,
  taskId: string,
): string | undefined {
  let task = store.tasks.get(taskId);
  const seen = new Set<string>();
  while (task?.parentTaskId && !seen.has(task.id)) {
    seen.add(task.id);
    const parent = store.tasks.get(task.parentTaskId);
    if (!parent) break;
    task = parent;
  }
  return task?.requestedBy;
}

/**
 * An agent's rating of a subtask it asked for (ADR 0173 §7): only a final task
 * whose parent is the agent's current task. It is stored as source agent and
 * status noted, whatever it says: the feedback agent never triages it.
 */
export function rateSubtask(
  store: Transactional & FeedbackRepos & Pick<Repositories, "tasks">,
  by: AgentId,
  currentTask: string,
  req: Omit<GiveFeedback, "source">,
): FeedbackView {
  const task = store.tasks.get(req.taskId);
  if (!task) throw new TaskNotFoundError(req.taskId, { ofCaller: false });
  checkSubtask(task, currentTask);
  checkEnded(task);
  checkNotTrial(task, rootRequester(store, currentTask));
  const rating = ratingOf(req.rating);
  const comment = text(req.comment, "comment");
  const expected = text(req.expected, "expected");
  const categories = categoriesOf(req.categories);
  return store.transaction(() => {
    const earlier = store.feedback.of(task.id, by);
    const f = store.feedback.upsert({
      taskId: task.id,
      agent: task.agent,
      givenBy: by,
      source: "agent",
      rating,
      categories,
      ...(comment && { comment }),
      ...(expected && { expected }),
      status: "noted",
    });
    store.tasks.append(
      task.id,
      "feedback.given",
      givenEvent(f, earlier !== null),
    );
    return feedbackView(store, f);
  });
}

/** Feedback the caller gave (the human sees all), newest first. */
export function listFeedback(
  store: FeedbackRepos & Pick<Repositories, "tasks">,
  caller: Caller,
  q: { taskId?: string; agent?: string; status?: unknown; limit?: number } = {},
): FeedbackView[] {
  const status = q.status === undefined ? undefined : statusOf(q.status);
  return store.feedback
    .list({
      ...(caller !== "human" && { givenBy: caller }),
      ...(q.taskId && { taskId: q.taskId }),
      ...(q.agent && { agent: q.agent }),
      ...(status && { status }),
      limit: q.limit ?? 50,
    })
    .map((f) => feedbackView(store, f));
}
