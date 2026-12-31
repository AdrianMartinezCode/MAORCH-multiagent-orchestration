/** What features suggest a session does when its own task ends (ADR 0126, 0128). */
export interface NoticeHintReader {
  hints(): string[];
}
