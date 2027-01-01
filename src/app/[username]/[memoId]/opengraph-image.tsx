import { getPublicComparisonMemo } from "@/lib/server/comparison-memos";
import {
  OG_IMAGE_SIZE,
  renderMemoOgImage,
  renderSiteOgImage,
} from "@/lib/server/og-image";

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

  // 非公開・存在しないメモは内容を出さず、サイト共通の画像を返す。
  return memo ? renderMemoOgImage(memo) : renderSiteOgImage();
}
