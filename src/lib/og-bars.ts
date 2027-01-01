import { calculateProductTotal } from "@/lib/comparison-scoring";
import type { ComparisonData } from "@/lib/types";

const OG_BARS_MAX_COUNT = 7;
/** 0 点の候補も「並んでいる」ことが分かるように残す高さ。 */
const MIN_RATIO = 0.12;
/** 採点がまだ無いメモで使う高さ。差があるように見せないため全候補で揃える。 */
const UNSCORED_RATIO = 0.5;

export interface OgBar {
  /** 棒の高さ（0-1）。 */
  ratio: number;
  selected: boolean;
}

/**
 * OGP 画像に描く棒を作る。高さは加重合計点の達成率、並びは候補の登録順。
 * 候補が多いときは先頭から採用するが、選んだ候補は必ず残す。
 */
export function buildOgBars(data: ComparisonData): OgBar[] {
  const bars = data.products.map((product) => ({
    ratio:
      calculateProductTotal(product, data.decisionPoints, data.scores)
        .percentage / 100,
    selected: product.id === data.selectedProductId,
  }));
  const hasScore = bars.some((bar) => bar.ratio > 0);
  const visible = bars.slice(0, OG_BARS_MAX_COUNT);
  const selectedBar = bars.find((bar) => bar.selected);

  if (selectedBar && !visible.includes(selectedBar)) {
    visible[visible.length - 1] = selectedBar;
  }

  return visible.map((bar) => ({
    ...bar,
    ratio: hasScore
      ? Math.min(1, Math.max(MIN_RATIO, bar.ratio))
      : UNSCORED_RATIO,
  }));
}
