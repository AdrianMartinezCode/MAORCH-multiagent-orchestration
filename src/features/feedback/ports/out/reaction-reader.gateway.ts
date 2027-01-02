import type {
  ReaderInput,
  ReaderOutput,
} from "../../domain/model/reaction-reading.ts";

export interface ReactionReaderGateway {
  /** Never throws. */
  read(input: ReaderInput): Promise<ReaderOutput>;
}
