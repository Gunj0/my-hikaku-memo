/** 文字幅の概算（全角 = 1）。描画前に行数を見積もるためだけに使う。 */
function estimateWidth(text: string) {
  return [...text].reduce((width, character) => {
    if (/[A-Z@%&]/.test(character)) {
      return width + 0.72;
    }

    return width + (/[\x20-\x7e\uff61-\uff9f]/.test(character) ? 0.6 : 1);
  }, 0);
}

/** 単語ごとに分ける。記号や空白は行頭に来ないよう直前の単語へ付ける。 */
function splitWords(text: string) {
  const words: string[] = [];
  let joinNext = false;

  for (const { segment, isWordLike } of new Intl.Segmenter("ja", {
    granularity: "word",
  }).segment(text)) {
    const isOpening = /^[「『（(［[【〈《“‘]$/.test(segment);

    if (words.length > 0 && (joinNext || (!isWordLike && !isOpening))) {
      words[words.length - 1] += segment;
    } else {
      words.push(segment);
    }

    joinNext = isOpening;
  }

  return words;
}

function breakLines(text: string, maxWidth: number) {
  const lines = [""];

  const append = (part: string) => {
    const current = lines[lines.length - 1];

    if (current && estimateWidth((current + part).trimEnd()) > maxWidth) {
      lines.push(part);
    } else {
      lines[lines.length - 1] = current + part;
    }
  };

  for (const word of splitWords(text)) {
    // 1 行に収まらない長い単語だけは途中で折り返す。
    if (estimateWidth(word) > maxWidth) {
      [...word].forEach(append);
    } else {
      append(word);
    }
  }

  return lines.map((line) => line.trim()).filter(Boolean);
}

const TITLE_LAYOUTS = [
  { fontSize: 66, maxLines: 2 },
  { fontSize: 56, maxLines: 3 },
  { fontSize: 46, maxLines: 3 },
];

/**
 * OGP 画像のタイトルを、単語の途中で切らずに全文が収まる最大の文字サイズで改行する。
 * 画像の描画エンジンは日本語の単語を区別せず、どこでも改行してしまう。
 */
export function layoutOgTitle(title: string, width: number) {
  const layouts = TITLE_LAYOUTS.map(({ fontSize, maxLines }) => ({
    fontSize,
    maxLines,
    lines: breakLines(title, width / fontSize),
  }));
  const { fontSize, maxLines, lines } =
    layouts.find((layout) => layout.lines.length <= layout.maxLines) ??
    layouts[layouts.length - 1];

  return { fontSize, lines: lines.slice(0, maxLines) };
}
