import { buildOgBars } from "@/lib/og-bars";
import type { ComparisonData } from "@/lib/types";
import { describe, expect, it } from "vitest";

function buildData(scores: number[], selectedIndex: number | null) {
  return {
    category: "",
    categoryMemo: "",
    decisionPoints: [{ id: "p", name: "価格", weight: 3, memo: "" }],
    pointsMemo: "",
    products: scores.map((_, index) => ({
      id: `${index}`,
      name: `候補${index}`,
      memo: "",
    })),
    productsMemo: "",
    scores: scores.map((score, index) => ({
      productId: `${index}`,
      pointId: "p",
      score,
      memo: "",
    })),
    selectedProductId: selectedIndex === null ? null : `${selectedIndex}`,
    decisionMemo: "",
  } satisfies ComparisonData;
}

describe("buildOgBars", () => {
  it("達成率を高さにし、登録順のまま選んだ候補に印を付ける", () => {
    expect(buildOgBars(buildData([2, 5, 0], 0))).toEqual([
      { ratio: 0.4, selected: true },
      { ratio: 1, selected: false },
      { ratio: 0.12, selected: false },
    ]);
  });

  it("未採点なら高さを揃える", () => {
    expect(buildOgBars(buildData([0, 0], null))).toEqual([
      { ratio: 0.5, selected: false },
      { ratio: 0.5, selected: false },
    ]);
  });

  it("候補が多くても選んだ候補を残す", () => {
    const bars = buildOgBars(buildData([1, 1, 1, 1, 1, 1, 1, 1, 1, 5], 9));

    expect(bars).toHaveLength(7);
    expect(bars.at(-1)).toEqual({ ratio: 1, selected: true });
  });

  it("候補が無ければ空にする", () => {
    expect(buildOgBars(buildData([], null))).toEqual([]);
  });
});
