import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Topic } from "../../domain/model/topic.ts";
import type { RecallTopicQuery } from "../../queries/recall-topic/recall-topic.query.ts";

export interface RecallTopicPort extends UseCase<RecallTopicQuery, Topic> {}
