import { getPublicComparisonMemo } from "@/lib/server/comparison-memos";
import { getCachedOgImage } from "@/lib/server/og-image-cache";
import { OG_IMAGE_SIZE, renderMemoOgImage } from "@/lib/server/og-image";
import { getMemoOgImagePath } from "@/lib/seo";

export const size = OG_IMAGE_SIZE;

export const contentType = "image/png";

type MemoImageProps = {
  params: Promise<{
    username: string;
    memoId: string;
  }>;
};

export default async function OpenGraphImage({ params }: MemoImageProps) {
  const { memoId } = await params;
  const memo = await getPublicComparisonMemo(memoId);

  // 非公開・存在しないメモは内容を出さず、サイト共通の画像へ送る。
  if (!memo) {
    return new Response(null, {
      status: 307,
      headers: { Location: "/ogp.png", "Cache-Control": "no-store" },
    });
  }

  // 公開中かどうかは上で毎回確かめる。キャッシュは描画だけを省く。
  const path = getMemoOgImagePath(`/memo/${memo.id}`, memo.updatedAt);
  const author = encodeURIComponent(memo.author.name ?? "");

  return getCachedOgImage(`${path}&author=${author}`, () =>
    renderMemoOgImage(memo),
  );
}
