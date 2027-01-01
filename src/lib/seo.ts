import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { ComparisonData } from "@/lib/types";
import type { Metadata } from "next";
import { headers } from "next/headers";

const DEFAULT_SITE_URL = "http://localhost:3000";
const SITE_NAME = "オレの比較メモ";
const DEFAULT_OG_IMAGE = "/ogp.png";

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

const MEMO_DESCRIPTION_MAX_LENGTH = 120;

/**
 * メモ詳細の description。検索結果で内容が伝わるよう、候補・観点・結論を載せる。
 * 定型文だけだと全メモがほぼ同じ説明になり、検索エンジンに使われにくい。
 */
export function buildMemoDescription(input: {
  title: string;
  category: string;
  authorName: string;
  data: ComparisonData;
}) {
  const { title, category, authorName, data } = input;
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

  const description = [
    `${authorName}さんの比較メモ「${title}」${category ? `（${category}）` : ""}。`,
    products ? `${products}${points ? `を${points}で` : "を"}比較。` : "",
    selected ? `結論は${selected}。` : "",
    reason,
  ].join("");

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
