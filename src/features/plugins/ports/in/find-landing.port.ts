import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { LandArgs } from "../../domain/model/landing.ts";
import type { FindLandingQuery } from "../../queries/find-landing/find-landing.query.ts";

export interface FindLandingPort extends UseCase<FindLandingQuery, LandArgs> {}
