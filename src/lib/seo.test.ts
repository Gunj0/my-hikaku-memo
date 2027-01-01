import { buildBreadcrumbJsonLd, buildMemoDescription } from "@/lib/seo";
import type { ComparisonData } from "@/lib/types";
import { describe, expect, it } from "vitest";

const data: ComparisonData = {
  category: "デスク",
  categoryMemo: "",
  decisionPoints: [{ id: "p", name: "価格", weight: 3, memo: "" }],
  pointsMemo: "",
  products: [
    { id: "a", name: "候補A", memo: "" },
    { id: "b", name: "候補B", memo: "" },
  ],
  productsMemo: "",
  scores: [],
  selectedProductId: "a",
  decisionMemo: "低くまで\n下がるため",
};
const base = { title: "昇降デスク", category: "デスク", authorName: "山田" };

describe("buildMemoDescription", () => {
  it("候補・観点・結論・理由を含める", () => {
    expect(buildMemoDescription({ ...base, data })).toBe(
      "山田さんの比較メモ「昇降デスク」（デスク）。候補A、候補Bを価格で比較。結論は候補A。低くまで 下がるため",
    );
  });

  it("未入力の項目は省く", () => {
    expect(
      buildMemoDescription({
        ...base,
        category: "",
        data: {
          ...data,
          products: [],
          decisionPoints: [],
          selectedProductId: null,
          decisionMemo: "",
        },
      }),
    ).toBe("山田さんの比較メモ「昇降デスク」。");
  });

  it("長い場合は 120 文字に収める", () => {
    const description = buildMemoDescription({
      ...base,
      data: { ...data, decisionMemo: "あ".repeat(500) },
    });

    expect(description).toHaveLength(120);
    expect(description.endsWith("…")).toBe(true);
  });
});

describe("buildBreadcrumbJsonLd", () => {
  it("1 から始まる順番と絶対 URL を付ける", () => {
    const { itemListElement } = buildBreadcrumbJsonLd(
      [
        { name: "ホーム", path: "/" },
        { name: "一覧", path: "/foo" },
      ],
      "https://example.com",
    );

    expect(itemListElement.map(({ position, item }) => [position, item])).toEqual(
      [
        [1, "https://example.com/"],
        [2, "https://example.com/foo"],
      ],
    );
  });
});
