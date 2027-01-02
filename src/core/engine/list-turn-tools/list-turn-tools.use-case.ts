import type { ToolSpec } from "../../turn/domain/model/tool-call.ts";
import type { ToolOfferReader } from "../../turn/ports/out/tool-offer.reader.ts";
import { turnToolSpecs } from "../tool-call/bus-tools.ts";
import type { ListTurnToolsPort } from "./list-turn-tools.port.ts";
import type { ListTurnToolsQuery } from "./list-turn-tools.query.ts";

export class ListTurnToolsUseCase implements ListTurnToolsPort {
  constructor(private readonly toolOffers: ToolOfferReader) {}

  execute({ spec, thread }: ListTurnToolsQuery): ToolSpec[] {
    return turnToolSpecs(spec, thread, this.toolOffers);
  }
}
