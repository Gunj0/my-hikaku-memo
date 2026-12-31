import {
  createInitialComparisonData,
  isSameComparisonData,
} from "@/lib/comparison-state";
import { describe, expect, it } from "vitest";

describe("isSameComparisonData", () => {
  it("キー順だけが異なるデータは同じとみなす", () => {
    const data = createInitialComparisonData();
    const reordered = {
      ...data,
      products: data.products.map(({ id, name, memo }) => ({ memo, name, id })),
    };

    expect(isSameComparisonData(data, reordered)).toBe(true);
  });

  it("内容の変更を検出する", () => {
    const data = createInitialComparisonData();

    expect(
      isSameComparisonData(data, { ...data, decisionMemo: "決めた" }),
    ).toBe(false);
  });
});
