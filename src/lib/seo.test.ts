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
const base = { title: "昇降デスク", category: "デスク" };

describe("buildMemoDescription", () => {
  it("候補・観点・結論・理由を含める", () => {
    expect(buildMemoDescription({ ...base, data })).toBe(
      "「昇降デスク」の比較メモ。カテゴリはデスク。候補A、候補Bを価格で比較。結論は候補A。低くまで 下がるため",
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
    ).toBe("「昇降デスク」の比較メモ。");
  });

  it("長い場合は 120 文字に収める", () => {
    const description = buildMemoDescription({
      ...base,
      data: { ...data, decisionMemo: "あ".repeat(500) },
    });

    expect(description).toHaveLength(120);
    expect(description.endsWith("…")).toBe(true);
  });

  it("名前がすべて上限の長さでも結論と理由を残す", () => {
    const long = (head: string) => head.padEnd(30, "長");
    const description = buildMemoDescription({
      title: long("題"),
      category: long("類"),
      data: {
        ...data,
        products: ["甲", "乙", "丙"].map((name, index) => ({
          id: index === 0 ? "a" : name,
          name: long(name),
          memo: "",
        })),
        decisionPoints: ["価", "重", "色"].map((name) => ({
          id: name,
          name: long(name),
          weight: 3,
          memo: "",
        })),
        decisionMemo: "静かだったから",
      },
    });

    expect(description.length).toBeLessThanOrEqual(120);
    expect(description).toContain(`結論は${long("甲")}。静かだったから`);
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
