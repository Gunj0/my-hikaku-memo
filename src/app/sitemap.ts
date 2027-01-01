import type { MetadataRoute } from "next";

import { getAbsoluteUrl, getRequestSiteUrl } from "@/lib/seo";
import { listPublicComparisonMemoSitemapEntries } from "@/lib/server/comparison-memos";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = await getRequestSiteUrl();
  const publicMemos = await listPublicComparisonMemoSitemapEntries();

  // 公開メモを 1 件以上持つユーザーのプロフィールのみ掲載する。
  // `/{username}` の noIndex 条件と一致させること。
  // lastModified は実際の更新日時が分かるものにだけ付ける。毎回現在時刻を返すと、
  // 検索エンジンが sitemap 全体の lastmod を信用しなくなる。
  // publicMemos は更新の新しい順なので、各ユーザーの最初の 1 件が最終更新になる。
  const profileUpdatedAt = new Map<string, string>();

  for (const memo of publicMemos) {
    if (!profileUpdatedAt.has(memo.username)) {
      profileUpdatedAt.set(memo.username, memo.updatedAt);
    }
  }

  const publicProfiles = [...profileUpdatedAt]
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([username, updatedAt]) => ({
      url: getAbsoluteUrl(`/${username}`, siteUrl),
      lastModified: new Date(updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));
  const staticPages: MetadataRoute.Sitemap = [
    {
      url: getAbsoluteUrl("/terms", siteUrl),
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: getAbsoluteUrl("/privacy", siteUrl),
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: getAbsoluteUrl("/commercial-disclosure", siteUrl),
      changeFrequency: "yearly",
      priority: 0.2,
    },
  ];

  return [
    {
      url: getAbsoluteUrl("/", siteUrl),
      changeFrequency: "daily",
      priority: 1,
    },
    ...staticPages,
    ...publicProfiles,
    ...publicMemos.map((memo) => ({
      url: getAbsoluteUrl(`/${memo.username}/${memo.id}`, siteUrl),
      lastModified: new Date(memo.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
