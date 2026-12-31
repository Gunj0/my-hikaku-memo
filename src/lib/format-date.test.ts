import { formatDateTime } from "@/lib/format-date";
import { describe, expect, it } from "vitest";

describe("formatDateTime", () => {
  it("実行環境のタイムゾーンに関わらず日本時間で表示する", () => {
    // UTC では前日。日付をまたぐ値で確かめる。
    expect(formatDateTime("2026-01-01T16:05:09.000Z")).toBe(
      "2026/1/2 1:05:09",
    );
  });
});
