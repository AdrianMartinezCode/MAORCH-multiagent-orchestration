import type { NoticeHintReader } from "../../../core/subscription/ports/out/notice-hint.reader.ts";
import { registry } from "../../../features/registry.ts";

/** Each registered feature's hint for the end of a task (ADR 0128). */
export class RegistryNoticeHintReader implements NoticeHintReader {
  hints(): string[] {
    return registry.externalParts.flatMap((p) =>
      p.noticeHint ? [p.noticeHint] : [],
    );
  }
}
