import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { ComparisonData } from "@/lib/types";
import type { Metadata } from "next";
import { headers } from "next/headers";

const DEFAULT_SITE_URL = "http://localhost:3000";
const SITE_NAME = "あなたの比較メモ";
/**
 * OGP 画像の版。SNS は画像を URL 単位で長く保持するため、デザインを変えたら上げる。
 */
const OG_IMAGE_VERSION = 2;
const DEFAULT_OG_IMAGE = `/ogp.png?v=${OG_IMAGE_VERSION}`;

function normalizeSiteUrl(value?: string) {
  if (!value) {
    return DEFAULT_SITE_URL;
  }

  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function getRuntimeEnvSiteUrl() {
  try {
    const { env } = getCloudflareContext();
    const runtimeEnv = env as Partial<
      CloudflareEnv & {
        NEXT_PUBLIC_SITE_URL: string;
        SITE_URL: string;
      }
    >;

    const configuredUrl =
      runtimeEnv.NEXT_PUBLIC_SITE_URL ?? runtimeEnv.SITE_URL;

    return configuredUrl ? normalizeSiteUrl(configuredUrl) : undefined;
  } catch {
    return undefined;
  }
}

function getConfiguredSiteUrl() {
  return (
    getRuntimeEnvSiteUrl() ??
    normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL)
  );
}

function buildSiteUrlFromHeaders(
  headerStore: Awaited<ReturnType<typeof headers>>,
) {
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");

  if (!host) {
    return undefined;
  }

  const protocol =
    headerStore.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https");

  return normalizeSiteUrl(`${protocol}://${host}`);
}

function isLoopbackSiteUrl(siteUrl: string) {
  try {
    const hostname = new URL(siteUrl).hostname;

    return hostname === "127.0.0.1" || hostname === "localhost";
  } catch {
    return false;
  }
}

function assertSafeConfiguredSiteUrl(siteUrl?: string) {
  if (process.env.NEXTJS_ENV !== "production") {
    return;
  }

  if (!siteUrl || isLoopbackSiteUrl(siteUrl)) {
    throw new Error(
      "NEXT_PUBLIC_SITE_URL または SITE_URL に本番公開 URL を設定してください。",
    );
  }
}

export function getSiteUrl() {
  const configuredSiteUrl = getConfiguredSiteUrl();

  assertSafeConfiguredSiteUrl(configuredSiteUrl);

  return configuredSiteUrl;
}

export async function getRequestSiteUrl() {
  const configuredSiteUrl = getConfiguredSiteUrl();

  assertSafeConfiguredSiteUrl(configuredSiteUrl);

  if (configuredSiteUrl && !isLoopbackSiteUrl(configuredSiteUrl)) {
    return configuredSiteUrl;
  }

  try {
    if (process.env.NEXTJS_ENV !== "production") {
      const headerStore = await headers();
      const siteUrl = buildSiteUrlFromHeaders(headerStore);

      if (siteUrl && isLoopbackSiteUrl(siteUrl)) {
        return siteUrl;
      }
    }
  } catch {
    // headers() is unavailable during static evaluation.
  }

  if (configuredSiteUrl) {
    return configuredSiteUrl;
  }

  return DEFAULT_SITE_URL;
}

export function getAbsoluteUrl(path = "/", siteUrl = getSiteUrl()) {
  return new URL(path, `${normalizeSiteUrl(siteUrl)}/`).toString();
}

export function getDefaultOgImageUrl(siteUrl = getSiteUrl()) {
  return getAbsoluteUrl(DEFAULT_OG_IMAGE, siteUrl);
}
export function serializeJsonLd(jsonLd: Record<string, unknown>) {
  return JSON.stringify(jsonLd)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

type BuildMetadataInput = {
  title: string;
  description: string;
  path?: string;
  noIndex?: boolean;
  keywords?: string[];
  image?: string;
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  siteUrl?: string;
};

export function buildMetadata({
  title,
  description,
  path = "/",
  noIndex = false,
  keywords,
  image,
  type = "website",
  publishedTime,
  modifiedTime,
  siteUrl,
}: BuildMetadataInput): Metadata {
  const resolvedSiteUrl = normalizeSiteUrl(siteUrl ?? getSiteUrl());
  const canonical = getAbsoluteUrl(path, resolvedSiteUrl);
  const ogImage = image ?? getDefaultOgImageUrl(resolvedSiteUrl);

  return {
    title,
    description,
    keywords,
    alternates: {
      canonical,
    },
    openGraph: {
      type,
      locale: "ja_JP",
      url: canonical,
      siteName: SITE_NAME,
      title,
      description,
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
      publishedTime,
      modifiedTime,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
    robots: noIndex
      ? {
          index: false,
          follow: false,
          googleBot: {
            index: false,
            follow: false,
            noimageindex: true,
          },
        }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        },
    metadataBase: new URL(resolvedSiteUrl),
  };
}

/** メモ個別の OGP 画像のパス。編集後は更新日時で URL が変わり、新しい画像になる。 */
export function getMemoOgImagePath(memoPath: string, updatedAt: string) {
  return `${memoPath}/opengraph-image?v=${OG_IMAGE_VERSION}-${Date.parse(updatedAt)}`;
}

const MEMO_DESCRIPTION_MAX_LENGTH = 120;
/** 長い名前が並んでも、決定理由のために残しておく文字数。 */
const MEMO_DESCRIPTION_REASON_MIN_LENGTH = 30;

/**
 * メモ詳細の description。検索結果で内容が伝わるよう、候補・観点・結論を載せる。
 * 定型文だけだと全メモがほぼ同じ説明になり、検索エンジンに使われにくい。
 *
 * 長いときに末尾から切ると結論と理由が先に消えるため、その分を確保したうえで
 * カテゴリと比較内容は収まる場合だけ入れる。
 */
export function buildMemoDescription(input: {
  title: string;
  category: string;
  data: ComparisonData;
}) {
  const { title, category, data } = input;
  const joinNames = (items: { name: string }[]) =>
    items
      .map((item) => item.name.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join("、");
  const products = joinNames(data.products);
  const points = joinNames(data.decisionPoints);
  const selected = data.products
    .find((product) => product.id === data.selectedProductId)
    ?.name.trim();
  const reason = data.decisionMemo.trim().replace(/\s+/g, " ");

  let head = `「${title}」の比較メモ。`;
  const conclusion = selected ? `結論は${selected}。` : "";
  const reservedLength =
    conclusion.length +
    Math.min(reason.length, MEMO_DESCRIPTION_REASON_MIN_LENGTH);

  for (const detail of [
    category ? `カテゴリは${category}。` : "",
    products ? `${products}を${points ? `${points}で` : ""}比較。` : "",
  ]) {
    if (
      head.length + detail.length + reservedLength <=
      MEMO_DESCRIPTION_MAX_LENGTH
    ) {
      head += detail;
    }
  }

  const description = `${head}${conclusion}${reason}`;

  return description.length > MEMO_DESCRIPTION_MAX_LENGTH
    ? `${description.slice(0, MEMO_DESCRIPTION_MAX_LENGTH - 1)}…`
    : description;
}

/** パンくずの構造化データ。先頭から順に渡す。 */
export function buildBreadcrumbJsonLd(
  items: { name: string; path: string }[],
  siteUrl: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: getAbsoluteUrl(item.path, siteUrl),
    })),
  };
}

export function buildArticleJsonLd(input: {
  title: string;
  description: string;
  path: string;
  image?: string;
  publishedTime: string;
  modifiedTime: string;
  authorName: string;
  authorPath: string;
  siteUrl?: string;
}) {
  const resolvedSiteUrl = normalizeSiteUrl(input.siteUrl ?? getSiteUrl());
  const image = input.image ?? getDefaultOgImageUrl(resolvedSiteUrl);

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.title,
    description: input.description,
    inLanguage: "ja-JP",
    datePublished: input.publishedTime,
    dateModified: input.modifiedTime,
    mainEntityOfPage: getAbsoluteUrl(input.path, resolvedSiteUrl),
    image: [image],
    author: {
      "@type": "Person",
      name: input.authorName,
      url: getAbsoluteUrl(input.authorPath, resolvedSiteUrl),
    },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: {
        "@type": "ImageObject",
        url: getDefaultOgImageUrl(resolvedSiteUrl),
      },
    },
  };
}
