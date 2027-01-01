import { DomainError } from "../../../shared/domain.error.ts";
import { MAX_BUCKETS, type MetricsBucket } from "../model/metrics-series.ts";

export class TooManyBucketsError extends DomainError {
  readonly kind = "invalid";

  constructor(count: number, bucket: MetricsBucket) {
    super(
      `${count} buckets of ${bucket} is too many buckets (at most ${MAX_BUCKETS}); use a larger bucket or a shorter range`,
    );
  }
}
