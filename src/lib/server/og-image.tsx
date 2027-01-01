import { ImageResponse } from "next/og";

import { buildOgBars, type OgBar } from "@/lib/og-bars";
import { layoutOgTitle } from "@/lib/og-title";
import type { PublicComparisonMemo } from "@/lib/types";
import { getDisplayName } from "@/lib/user-display";

export const OG_IMAGE_SIZE = { width: 1200, height: 630 };

/** next/og の既定は 1 年間の immutable。編集や非公開化が反映されるよう短くする。 */
const OG_IMAGE_HEADERS = { "Cache-Control": "public, max-age=86400" };

const SITE_NAME = "あなたの比較メモ";
const FONT_NAME = "Noto Sans JP";
const COLOR = {
  background: "#010409",
  foreground: "#f0f6fc",
  muted: "#9fa7c3",
  bar: "#1a2238",
  barEdge: "#33406b",
  selected: "#238636",
  selectedEdge: "#56d364",
};

/** サイト共通画像の棒。特定のメモの得点ではなく、モチーフとしての見本。 */
const SAMPLE_BARS: OgBar[] = [
  { ratio: 0.46, selected: false },
  { ratio: 0.68, selected: false },
  { ratio: 0.92, selected: true },
  { ratio: 0.56, selected: false },
  { ratio: 0.34, selected: false },
];

/**
 * 使う文字だけを含む Noto Sans JP を取得する。
 *
 * next/og は日本語フォントを自動で補うが標準の太さしか無く、見出しが細字になる。
 * 取得できないときは undefined を返し、その自動補完に任せて画像自体は必ず返す。
 */
async function loadFonts(text: string) {
  const characters = [...new Set(text)].sort().join("");

  try {
    return await Promise.all(
      ([400, 700] as const).map(async (weight) => {
        const signal = AbortSignal.timeout(3000);
        // User-Agent がブラウザでなければ、Satori が読める TrueType が返る。
        const cssResponse = await fetch(
          `https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@${weight}&text=${encodeURIComponent(characters)}`,
          { headers: { "User-Agent": "og-image" }, signal },
        );
        const fontUrl = (await cssResponse.text()).match(
          /src: url\((.+?)\) format\('truetype'\)/,
        )?.[1];

        if (!fontUrl) {
          throw new Error("TrueType font not found");
        }

        const fontResponse = await fetch(fontUrl, { signal });

        if (!fontResponse.ok) {
          throw new Error(`Font request failed: ${fontResponse.status}`);
        }

        return {
          name: FONT_NAME,
          data: await fontResponse.arrayBuffer(),
          weight,
          style: "normal" as const,
        };
      }),
    );
  } catch (error) {
    console.error("Failed to load OG image fonts", error);
    return undefined;
  }
}

function CheckIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path
        d="M5 12.5l5 5 9.5-10.5"
        stroke={color}
        strokeWidth="3.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** public/icon.svg と同じ図形。 */
function Brand() {
  const arrows = [
    "M41 15L32 6L23 15",
    "M41 49L32 58L23 49",
    "M15 23L6 32L15 41",
    "M49 23L58 32L49 41",
  ];

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <svg width="48" height="48" viewBox="0 0 64 64">
        {arrows.map((d) => (
          <path
            key={d}
            d={d}
            stroke="#ffffff"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        <path
          d="M24.5 31l6 6 11-11"
          stroke="#00fe44"
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div style={{ fontSize: 30, fontWeight: 700 }}>{SITE_NAME}</div>
    </div>
  );
}

/** 左の余白 64px を含む、文字を置く領域の幅。 */
const TEXT_WIDTH = { withBars: 752, full: 1136 };
const GLOW_RADIUS = 190;
const CHART = { width: 340, height: 470, gap: 14, badge: 64 };

/**
 * 候補を棒で並べ、選んだ 1 本だけを光らせる。下端は画面の外へ抜ける。
 *
 * 光は box-shadow ではなくグラデーションで描く。ぼかしは描画の CPU 時間を 4 倍以上に
 * 増やし、Workers の CPU 制限を超えてサイト全体が 503（error 1102）になる。
 */
function Bars({ bars }: { bars: OgBar[] }) {
  const barWidth = Math.min(
    84,
    (CHART.width - CHART.gap * (bars.length - 1)) / bars.length,
  );
  const badgeSize = Math.min(CHART.badge, barWidth);
  const selectedIndex = bars.findIndex((bar) => bar.selected);
  const selectedBar = bars[selectedIndex];

  return (
    <div
      style={{
        position: "absolute",
        right: 64,
        bottom: 0,
        width: CHART.width,
        height: CHART.height + CHART.badge + 16,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "flex-end",
        gap: CHART.gap,
      }}
    >
      {selectedBar ? (
        <div
          style={{
            position: "absolute",
            left:
              CHART.width -
              (bars.length - selectedIndex) * (barWidth + CHART.gap) +
              CHART.gap +
              barWidth / 2 -
              GLOW_RADIUS,
            bottom: CHART.height * selectedBar.ratio - GLOW_RADIUS * 1.2,
            width: GLOW_RADIUS * 2,
            height: GLOW_RADIUS * 2,
            background:
              "radial-gradient(circle, rgba(86, 211, 100, 0.34) 0%, rgba(86, 211, 100, 0.12) 38%, rgba(86, 211, 100, 0) 70%)",
          }}
        />
      ) : null}
      {bars.map((bar, index) => (
        <div
          key={index}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: barWidth,
          }}
        >
          {bar.selected ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: badgeSize,
                height: badgeSize,
                marginBottom: 16,
                borderRadius: badgeSize,
                background: COLOR.selectedEdge,
              }}
            >
              <CheckIcon size={badgeSize * 0.7} color={COLOR.background} />
            </div>
          ) : null}
          <div
            style={{
              display: "flex",
              width: barWidth,
              height: Math.round(CHART.height * bar.ratio),
              borderTopLeftRadius: 12,
              borderTopRightRadius: 12,
              borderTop: `4px solid ${bar.selected ? COLOR.selectedEdge : COLOR.barEdge}`,
              background: bar.selected
                ? `linear-gradient(180deg, #2ea043 0%, ${COLOR.selected} 100%)`
                : `linear-gradient(180deg, ${COLOR.bar} 0%, #0d1322 100%)`,
            }}
          />
        </div>
      ))}
    </div>
  );
}

function Frame({
  bars,
  children,
}: {
  bars: OgBar[];
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        width: "100%",
        height: "100%",
        background: COLOR.background,
        color: COLOR.foreground,
        fontFamily: `"${FONT_NAME}", sans-serif`,
      }}
    >
      {bars.length > 0 ? <Bars bars={bars} /> : null}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: bars.length > 0 ? TEXT_WIDTH.withBars : TEXT_WIDTH.full,
          height: "100%",
          padding: "52px 0 52px 64px",
        }}
      >
        <Brand />
        {children}
      </div>
    </div>
  );
}

const SITE_COPY = {
  headline: ["「なぜ選んだか」を、", "ちゃんと残そう。"],
  description: "比べて、選んで、理由まで残せるメモアプリ",
  footer: "ログインなしで、すぐ始められます",
};

/**
 * サイト共通の画像。リクエスト時には使わず、`pnpm ogp:generate` で public/ogp.png に
 * 書き出す。静的ファイルなら Worker を起動せずに返せる。
 */
export async function renderSiteOgImage() {
  return new ImageResponse(
    <Frame bars={SAMPLE_BARS}>
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            // 行頭の「 は左半分が空白なので、2 行目と頭が揃って見えるよう寄せる。
            fontSize: 70,
            fontWeight: 700,
            lineHeight: 1.35,
          }}
        >
          <div style={{ marginLeft: -35 }}>{SITE_COPY.headline[0]}</div>
          <div>{SITE_COPY.headline[1]}</div>
        </div>
        <div style={{ fontSize: 30, color: COLOR.muted }}>
          {SITE_COPY.description}
        </div>
      </div>
      <div style={{ fontSize: 26, color: COLOR.muted }}>{SITE_COPY.footer}</div>
    </Frame>,
    {
      ...OG_IMAGE_SIZE,
      fonts: await loadFonts(
        `${SITE_NAME}${SITE_COPY.headline.join("")}${SITE_COPY.description}${SITE_COPY.footer}`,
      ),
      headers: OG_IMAGE_HEADERS,
    },
  );
}

export async function renderMemoOgImage(memo: PublicComparisonMemo) {
  const { data, title } = memo;
  const bars = buildOgBars(data);
  const selectedName = data.products
    .find((product) => product.id === data.selectedProductId)
    ?.name.trim();
  const reason = data.decisionMemo.trim().replace(/\s+/g, " ").slice(0, 80);
  const label = selectedName ? "選んだもの" : "比較中";
  const conclusion = selectedName || memo.category;
  const footer = [
    data.products.length > 1 ? `${data.products.length}候補を比較` : "",
    `${getDisplayName(memo.author.name, "匿名ユーザー")}さんのメモ`,
  ]
    .filter(Boolean)
    .join("　");
  const titleLayout = layoutOgTitle(
    title,
    (bars.length > 0 ? TEXT_WIDTH.withBars : TEXT_WIDTH.full) - 64,
  );

  return new ImageResponse(
    <Frame bars={bars}>
      <div style={{ display: "flex", flexDirection: "column", gap: 30 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: titleLayout.fontSize,
            fontWeight: 700,
            lineHeight: 1.25,
            whiteSpace: "nowrap",
          }}
        >
          {titleLayout.lines.map((line, index) => (
            <div key={index}>{line}</div>
          ))}
        </div>
        {conclusion ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              paddingLeft: 24,
              borderLeft: `6px solid ${selectedName ? COLOR.selectedEdge : COLOR.barEdge}`,
            }}
          >
            <div
              style={{
                fontSize: 24,
                fontWeight: 700,
                color: selectedName ? COLOR.selectedEdge : COLOR.muted,
              }}
            >
              {label}
            </div>
            <div
              style={{
                display: "block",
                fontSize: conclusion.length <= 16 ? 42 : 34,
                fontWeight: 700,
                lineHeight: 1.3,
                lineClamp: 2,
                wordBreak: "break-word",
              }}
            >
              {conclusion}
            </div>
            {selectedName && reason ? (
              <div
                style={{
                  display: "block",
                  fontSize: 26,
                  lineHeight: 1.45,
                  color: COLOR.muted,
                  lineClamp: titleLayout.lines.length <= 2 ? 2 : 1,
                  wordBreak: "break-word",
                }}
              >
                {reason}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <div
        style={{
          display: "block",
          fontSize: 26,
          color: COLOR.muted,
          lineClamp: 1,
        }}
      >
        {footer}
      </div>
    </Frame>,
    {
      ...OG_IMAGE_SIZE,
      fonts: await loadFonts(
        `${SITE_NAME}${title}${label}${conclusion}${reason}${footer}…`,
      ),
      headers: OG_IMAGE_HEADERS,
    },
  );
}
