import { layoutOgTitle } from "@/lib/og-title";
import { describe, expect, it } from "vitest";

describe("layoutOgTitle", () => {
  it("単語の途中で改行しない", () => {
    const { fontSize, lines } = layoutOgTitle("低くまで下がる昇降デスク", 688);

    expect(fontSize).toBe(66);
    expect(lines).toHaveLength(2);
    expect(lines.join("")).toBe("低くまで下がる昇降デスク");
    expect(lines[1]).toMatch(/デスク$/);
    expect(lines[0]).not.toMatch(/デス?$/);
  });

  it("短いタイトルは 1 行にする", () => {
    expect(layoutOgTitle("マウス", 688)).toEqual({
      fontSize: 66,
      lines: ["マウス"],
    });
  });

  it.each([
    "在宅ワークと外出の両方で使える軽量ノートパソコンを選ぶメモ帳",
    "あ".repeat(30),
    "W".repeat(30),
    "「静音」ロボット掃除機（水拭き対応）の比較、2027年版です！",
  ])("上限の長さでも省略せず 3 行以内に収める: %s", (title) => {
    const { lines } = layoutOgTitle(title, 688);

    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join("")).toBe(title);
    for (const line of lines) {
      expect(line).not.toMatch(/^[、。）」！]/);
      expect(line).not.toMatch(/[「（]$/);
    }
  });
});
