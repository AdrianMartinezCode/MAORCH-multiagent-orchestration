import type { UseCase } from "../../../shared/use-case.ts";
import type { StoredMessage } from "../../domain/model/message.ts";
import type { FindMessageQuery } from "../../queries/find-message/find-message.query.ts";

export interface FindMessagePort
  extends UseCase<FindMessageQuery, StoredMessage | null> {}
